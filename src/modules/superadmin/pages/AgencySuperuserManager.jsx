import React, { useState, useEffect } from 'react';
import { supabase } from '../../../supabaseClient';
import { 
  Crown, ShieldCheck, UserPlus, Send, Trash2, CheckCircle2, 
  XCircle, Phone, Building2, HelpCircle, AlertCircle, Loader2, RefreshCw
} from 'lucide-react';

export default function AgencySuperuserManager({ agenciesProp = null }) {
  const [superusers, setSuperusers] = useState([]);
  const [agencies, setAgencies] = useState(agenciesProp || []);
  const [filterAgencyId, setFilterAgencyId] = useState('all');
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [testSendingId, setTestSendingId] = useState(null);

  // Form State
  const [fullName, setFullName] = useState('');
  const [telegramUserId, setTelegramUserId] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedAgencyId, setSelectedAgencyId] = useState('');
  const [agencyName, setAgencyName] = useState('AxonMarket');
  const [isGlobalSuperadmin, setIsGlobalSuperadmin] = useState(false);
  const [role, setRole] = useState('president'); // 'president' | 'owner' | 'manager' | 'auditor'

  useEffect(() => {
    if (Array.isArray(agenciesProp) && agenciesProp.length > 0) {
      setAgencies(agenciesProp);
      if (!selectedAgencyId && !isGlobalSuperadmin) {
        const master = agenciesProp.find(a => a.is_master) || agenciesProp[0];
        if (master) {
          setSelectedAgencyId(master.id || '');
          setAgencyName(master.name || 'AxonMarket');
        }
      }
    }
  }, [agenciesProp]);

  useEffect(() => {
    fetchSuperusers();
    if (!agenciesProp) fetchAgencies();
  }, []);

  async function fetchAgencies() {
    try {
      const { data, error } = await supabase
        .from('delivery_agencies')
        .select('id, name, code, telegram_group_id, is_master, is_active')
        .order('is_master', { ascending: false })
        .order('created_at', { ascending: true });
      if (!error && data && data.length > 0) {
        setAgencies(data);
        if (!selectedAgencyId && !isGlobalSuperadmin) {
          const master = data.find(a => a.is_master) || data[0];
          if (master) {
            setSelectedAgencyId(master.id || '');
            setAgencyName(master.name || 'AxonMarket');
          }
        }
      }
    } catch {}
  }

  async function fetchSuperusers() {
    setLoading(true);
    try {
      // 1. Intentar leer de la tabla dedicada
      let list = [];
      try {
        const { data, error } = await supabase
          .from('delivery_agency_superusers')
          .select('*')
          .order('created_at', { ascending: false });
        if (!error && data) {
          list = data;
        }
      } catch (tableErr) {
        console.warn('Tabla delivery_agency_superusers aún no creada en SQL, usando fallback:', tableErr);
      }

      // 2. Si la tabla está vacía o no existe, leer de platform_settings
      if (list.length === 0) {
        try {
          const { data: settingData } = await supabase
            .from('platform_settings')
            .select('value')
            .eq('key', 'delivery_agency_superusers')
            .maybeSingle();
          if (settingData && settingData.value) {
            list = JSON.parse(settingData.value);
          }
        } catch (setErr) {
          console.warn('Error leyendo platform_settings delivery_agency_superusers:', setErr);
        }
      }

      setSuperusers(list);
    } catch (e) {
      console.error('Error fetching superusers:', e);
    } finally {
      setLoading(false);
    }
  }

  async function syncSuperusers(newList) {
    // Sincronizar en platform_settings (garantía inmediata)
    try {
      await supabase.from('platform_settings').upsert({
        key: 'delivery_agency_superusers',
        value: JSON.stringify(newList)
      }, { onConflict: 'key' });
    } catch (e) {
      console.warn('No se pudo guardar en platform_settings:', e);
    }
  }

  async function handleAddSuperuser(e) {
    e.preventDefault();
    const cleanTgId = telegramUserId.trim().replace(/\D/g, '');
    const cleanName = fullName.trim();

    if (!cleanTgId) {
      alert('Debe ingresar un Telegram User ID numérico válido.');
      return;
    }
    if (!cleanName) {
      alert('Debe ingresar el nombre del directivo.');
      return;
    }

    setIsSubmitting(true);
    try {
      const matchedAgency = isGlobalSuperadmin
        ? null
        : agencies.find(a => String(a.id) === String(selectedAgencyId));
      const resolvedAgencyId = isGlobalSuperadmin
        ? null
        : (matchedAgency?.id && /^[0-9a-f-]{36}$/i.test(String(matchedAgency.id)) ? matchedAgency.id : null);
      const resolvedAgencyName = isGlobalSuperadmin
        ? 'Global (Todas las Agencias)'
        : (matchedAgency?.name || agencyName.trim() || 'AxonMarket');

      const newRecord = {
        id: crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(),
        telegram_user_id: cleanTgId,
        full_name: cleanName,
        phone: phone.trim() || null,
        agency_id: resolvedAgencyId,
        agency_name: resolvedAgencyName,
        is_global_superadmin: isGlobalSuperadmin,
        role: role || 'president',
        is_active: true,
        alert_on_accidents: true,
        alert_on_delays: true,
        created_at: new Date().toISOString()
      };

      // Intentar guardar en la tabla SQL (con fallback si aún no existen columnas nuevas)
      try {
        const { error: upErr } = await supabase
          .from('delivery_agency_superusers')
          .upsert([newRecord], { onConflict: 'telegram_user_id' });
        if (upErr) {
          const legacyRecord = { ...newRecord };
          delete legacyRecord.agency_id;
          delete legacyRecord.is_global_superadmin;
          await supabase.from('delivery_agency_superusers').upsert([legacyRecord], { onConflict: 'telegram_user_id' });
        }
      } catch (sqlErr) {
        console.warn('Tabla SQL no disponible, guardando en settings:', sqlErr);
      }

      // Guardar también en platform_settings
      const filtered = superusers.filter(u => u.telegram_user_id !== cleanTgId);
      const updated = [newRecord, ...filtered];
      await syncSuperusers(updated);

      setSuperusers(updated);
      setFullName('');
      setTelegramUserId('');
      setPhone('');
      alert(`✅ "${cleanName}" registrado exitosamente para ${resolvedAgencyName}.`);
    } catch (err) {
      console.error(err);
      alert('Error al registrar superusuario: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleToggleActive(user) {
    const updatedStatus = !user.is_active;
    try {
      try {
        await supabase.from('delivery_agency_superusers').update({ is_active: updatedStatus }).eq('telegram_user_id', user.telegram_user_id);
      } catch (e) {}

      const updated = superusers.map(u => u.telegram_user_id === user.telegram_user_id ? { ...u, is_active: updatedStatus } : u);
      await syncSuperusers(updated);
      setSuperusers(updated);
    } catch (err) {
      alert('Error cambiando estado del directivo');
    }
  }

  async function handleDelete(user) {
    if (!window.confirm(`¿Seguro que deseas REVOCAR el acceso gerencial a "${user.full_name}"?`)) return;

    try {
      try {
        await supabase.from('delivery_agency_superusers').delete().eq('telegram_user_id', user.telegram_user_id);
      } catch (e) {}

      const updated = superusers.filter(u => u.telegram_user_id !== user.telegram_user_id);
      await syncSuperusers(updated);
      setSuperusers(updated);
      alert('Acceso gerencial revocado correctamente.');
    } catch (err) {
      alert('Error al eliminar superusuario');
    }
  }

  async function handleSendGreeting(user) {
    setTestSendingId(user.telegram_user_id);
    try {
      const greetingText = `👔 <b>¡HOLA ${user.full_name.toUpperCase()}!</b> 🚀\n\nHas sido registrado formalmente como <b>Superusuario / Dueño de ${user.agency_name}</b> en AxonMarket.\n\nYa tienes acceso directo a la <b>Consola Gerencial en Tiempo Real</b> de tu flota:\n• <code>/gerencia</code> o botón <b>📊 Resumen Hoy</b>\n• <code>/gerencia choferes</code> o botón <b>🛵 Flota en Vivo</b>\n• <code>/gerencia tiendas</code> o botón <b>🏬 Comercios Activos</b>\n• <code>/gerencia alertas</code> o botón <b>🚨 Novedades</b>\n\n<i>Escribe /gerencia aquí para abrir tu menú ejecutivo.</i>`;

      // Enviar saludo exclusivamente vía Edge Function (sin exponer Bot Token en el cliente)
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      
      let sent = false;
      try {
        const edgeRes = await fetch(`${supabaseUrl}/functions/v1/telegram-bot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${anonKey}` },
          body: JSON.stringify({
            type: 'superuser_greeting',
            telegramUserId: user.telegram_user_id,
            message: greetingText
          })
        });
        const edgeData = await edgeRes.json().catch(() => ({}));
        if (edgeData?.success) sent = true;
      } catch (e) {
        console.error('Error llamando a telegram-bot:', e);
      }

      if (sent) {
        alert(`✅ Mensaje gerencial enviado exitosamente a ${user.full_name} por Telegram.`);
      } else {
        alert('⚠️ No se pudo entregar el mensaje. Verifica que el dueño haya iniciado conversación con @DeliveryAxonbot previamente.');
      }
    } catch (err) {
      alert('Error enviando mensaje: ' + err.message);
    } finally {
      setTestSendingId(null);
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-6">
      
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-amber-500/10 text-amber-700 rounded-2xl border border-amber-500/20 shadow-sm">
            <Crown className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-black text-slate-900 uppercase tracking-wider">
                Directores y Superusuarios de Agencia
              </h2>
              <span className="bg-amber-500/20 text-amber-700 text-[10px] font-black px-2.5 py-0.5 rounded-full border border-amber-500/30 uppercase tracking-widest">
                Multi-Agencia
              </span>
            </div>
            <p className="text-slate-600 text-xs sm:text-sm mt-0.5">
              Otorga control y monitoreo total del delivery en tiempo real dentro del Bot de Telegram.
            </p>
          </div>
        </div>

        <button 
          onClick={fetchSuperusers}
          className="p-2.5 bg-slate-100 hover:bg-[#E5E7EB] text-[#333333] rounded-xl transition-colors flex items-center justify-center gap-1.5 text-xs font-bold self-start sm:self-auto cursor-pointer"
          title="Refrescar lista"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Guía Operativa Desglosada: Bot de Telegram de Delivery (@DeliveryAxonbot) */}
      <div className="bg-gradient-to-br from-[#F8F9FA] via-white to-[#F8F9FA] border border-amber-500/30 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🤖</span>
            <h3 className="text-sm sm:text-base font-black text-slate-900 uppercase tracking-wider">
              Guía de Operaciones & Comandos del Bot de Telegram (@DeliveryAxonbot)
            </h3>
          </div>
          <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-700 border border-emerald-500/30">
            AxonMarket
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Bloque 1: Repartidores / Drivers */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-amber-700 font-black uppercase tracking-wider text-[11px]">
              <span>🛵</span>
              <span>1. Repartidores (Registro y Guardia)</span>
            </div>
            <ul className="space-y-2 text-[#333333] leading-relaxed">
              <li className="flex items-start gap-2">
                <code className="bg-slate-100 text-amber-700 px-1.5 py-0.5 rounded font-mono font-bold shrink-0">/start</code>
                <span>Inicia el bot privado, abre el teclado con botones interactivos y muestra el estatus.</span>
              </li>
              <li className="flex items-start gap-2">
                <code className="bg-slate-100 text-amber-700 px-1.5 py-0.5 rounded font-mono font-bold shrink-0">/id</code>
                <span>Muestra su ID numérico de Telegram para ser añadido a la flota desde este panel.</span>
              </li>
              <li className="flex items-start gap-2">
                <code className="bg-slate-100 text-emerald-700 px-1.5 py-0.5 rounded font-mono font-bold shrink-0">/disponible</code>
                <span>Se pone en servicio activo para recibir alertas inmediatas de nuevos pedidos.</span>
              </li>
              <li className="flex items-start gap-2">
                <code className="bg-slate-100 text-rose-700 px-1.5 py-0.5 rounded font-mono font-bold shrink-0">/descanso</code>
                <span>Pausa su turno para que el sistema no le asigne viajes temporalmente.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-blue-700 font-bold shrink-0">📍 GPS:</span>
                <span>Tocar <b>«Enviar Ubicación»</b> para que el despachador asigne carreras por cercanía real.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-amber-700 font-bold shrink-0">📦 Carreras:</span>
                <span>En cada aviso presiona: <b>«🛵 Aceptar»</b> ➔ <b>«📦 Retirado»</b> ➔ <b>«🏁 Entregado»</b>.</span>
              </li>
            </ul>
          </div>

          {/* Bloque 2: Directores y Dueños */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-700 font-black uppercase tracking-wider text-[11px]">
              <span>👑</span>
              <span>2. Directivos & Dueños (Auditoría Gerencial)</span>
            </div>
            <ul className="space-y-2 text-[#333333] leading-relaxed">
              <li className="flex items-start gap-2">
                <code className="bg-slate-100 text-emerald-700 px-1.5 py-0.5 rounded font-mono font-bold shrink-0">/reporte</code>
                <span>Balance total del día: pedidos despachados, comisiones cobradas y viajes por conductor.</span>
              </li>
              <li className="flex items-start gap-2">
                <code className="bg-slate-100 text-blue-700 px-1.5 py-0.5 rounded font-mono font-bold shrink-0">/ayer</code>
                <span>Auditoría financiera consolidada de todos los viajes del día anterior.</span>
              </li>
              <li className="flex items-start gap-2">
                <code className="bg-slate-100 text-purple-700 px-1.5 py-0.5 rounded font-mono font-bold shrink-0">/antier</code>
                <span>Auditoría de 2 días atrás.</span>
              </li>
              <li className="flex items-start gap-2">
                <code className="bg-slate-100 text-slate-900 px-1.5 py-0.5 rounded font-mono font-bold shrink-0">DD/MM/AAAA</code>
                <span>Escribir cualquier fecha (Ej: <b className="text-amber-700">10/11/2026</b>) para consultar su historial completo.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-[#E53935] font-bold shrink-0">🚨 Alertas:</span>
                <span>Notificación automática en caso de viaje retrasado (&gt;45 min) o reporte de accidente.</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="bg-amber-500/10 border border-amber-500/20 p-3 rounded-xl flex items-center justify-between text-xs text-amber-900">
          <span>💡 <b>Tip de Registro Rápido:</b> Pídele al nuevo repartidor que envíe un mensaje a <b className="text-slate-900">@DeliveryAxonbot</b> y presione <code className="bg-slate-50 px-1.5 py-0.5 rounded text-amber-700 font-mono">🆔 Mi ID</code>. Luego anota ese número en el formulario de abajo.</span>
        </div>
      </div>

      {/* Formulario de Registro */}
      <form onSubmit={handleAddSuperuser} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <h3 className="text-xs font-black uppercase tracking-widest text-slate-600 flex items-center gap-2">
          <UserPlus size={15} className="text-amber-700" />
          <span>Vincular Nuevo Directivo / Dueño</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Nombre Completo *</label>
            <input 
              type="text"
              required
              placeholder="Ej. Director AxonMarket"
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Telegram User ID (Numérico) *</label>
            <input 
              type="text"
              required
              placeholder="Ej. 123456789"
              value={telegramUserId}
              onChange={e => setTelegramUserId(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-mono focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Teléfono Móvil</label>
            <input 
              type="text"
              placeholder="Ej. 0424-1234567"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Agencia Asignada *</label>
            {agencies.length > 0 ? (
              <select
                value={isGlobalSuperadmin ? '__global__' : selectedAgencyId}
                onChange={e => {
                  const val = e.target.value;
                  if (val === '__global__') {
                    setIsGlobalSuperadmin(true);
                    setSelectedAgencyId('');
                    setAgencyName('Global (Todas las Agencias)');
                  } else {
                    setIsGlobalSuperadmin(false);
                    setSelectedAgencyId(val);
                    const ag = agencies.find(a => String(a.id) === String(val));
                    setAgencyName(ag?.name || '');
                  }
                }}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-amber-500/60 cursor-pointer"
              >
                {agencies.map(ag => (
                  <option key={ag.id || ag.telegram_group_id} value={ag.id || ''}>
                    {ag.name}{ag.is_master ? ' (Maestra)' : ''}
                  </option>
                ))}
                <option value="__global__">🌐 Global — Todas las Agencias</option>
              </select>
            ) : (
              <input
                type="text"
                placeholder="Ej. AxonMarket"
                value={agencyName}
                onChange={e => setAgencyName(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-amber-500/60"
              />
            )}
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Rol / Cargo</label>
            <select
              value={role}
              onChange={e => setRole(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-amber-500/60 cursor-pointer"
            >
              <option value="president">🏛️ Presidente de Agencia (Control de su Agencia)</option>
              <option value="owner">👑 Dueño / Directiva (Acceso Total + Alertas Accidentes)</option>
              <option value="manager">🛵 Supervisor Operativo (Flota, Choferes y Rutas)</option>
              <option value="auditor">📊 Auditor Financiero (Ventas, Fletes y Tiempos)</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={isSubmitting || !fullName || !telegramUserId}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-6 rounded-xl transition-all shadow-md shadow-blue-600/20 disabled:opacity-50 flex items-center gap-2 text-sm cursor-pointer"
          >
            {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
            <span>Habilitar Acceso Gerencial</span>
          </button>
        </div>
      </form>

      {/* Lista de Superusuarios */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <h3 className="text-xs font-black uppercase tracking-widest text-slate-600">
            Directores Habilitados ({superusers.filter(u => filterAgencyId === 'all' || (filterAgencyId === '__global__' ? u.is_global_superadmin : String(u.agency_id) === String(filterAgencyId))).length})
          </h3>
          {agencies.length > 0 && (
            <select
              value={filterAgencyId}
              onChange={e => setFilterAgencyId(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-amber-500/50 cursor-pointer"
            >
              <option value="all">Todas las Agencias</option>
              {agencies.map(ag => (
                <option key={ag.id || ag.telegram_group_id} value={ag.id || ''}>{ag.name}</option>
              ))}
              <option value="__global__">🌐 Superadmin Global</option>
            </select>
          )}
        </div>

        {superusers.filter(u => filterAgencyId === 'all' || (filterAgencyId === '__global__' ? u.is_global_superadmin : String(u.agency_id) === String(filterAgencyId))).length === 0 ? (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center text-[#6B7280] text-sm">
            No hay directores ni superusuarios registrados para este filtro.
          </div>
        ) : (
          <div className="space-y-3">
            {superusers
              .filter(u => filterAgencyId === 'all' || (filterAgencyId === '__global__' ? u.is_global_superadmin : String(u.agency_id) === String(filterAgencyId)))
              .map(user => {
              const isSending = testSendingId === user.telegram_user_id;
              const roleLabel = user.role === 'president' ? 'Presidente' : user.role === 'owner' ? 'Dueño General' : user.role === 'auditor' ? 'Auditor' : 'Supervisor';
              return (
                <div 
                  key={user.telegram_user_id}
                  className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-amber-500/30 transition-all"
                >
                  <div className="flex items-center gap-3.5">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${
                      user.is_active ? 'bg-amber-500/20 text-amber-700 border border-amber-500/30' : 'bg-slate-100 text-[#6B7280] border border-slate-200'
                    }`}>
                      {user.role === 'owner' ? '👑' : '👔'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-slate-900 text-sm sm:text-base">{user.full_name}</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider border ${
                          user.is_active 
                            ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20' 
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}>
                          {user.is_active ? 'Activo' : 'Suspendido'}
                        </span>
                        <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full border border-slate-200 font-mono">
                          {user.agency_name || 'AxonMarket'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-slate-600 mt-1 font-mono flex-wrap">
                        <span>ID Telegram: <b className="text-slate-900">{user.telegram_user_id}</b></span>
                        {user.phone && <span>• Tel: {user.phone}</span>}
                        <span>• Cargo: {roleLabel}</span>
                        {user.is_global_superadmin && <span className="text-emerald-700 font-bold">• 🌐 Global</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
                    <button
                      onClick={() => handleSendGreeting(user)}
                      disabled={isSending || !user.is_active}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-[#E5E7EB] text-amber-700 hover:text-amber-700 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 border border-slate-200 cursor-pointer disabled:opacity-40"
                      title="Enviar mensaje de bienvenida y verificar canal de Telegram"
                    >
                      {isSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                      <span>Probar Enlace</span>
                    </button>

                    <button
                      onClick={() => handleToggleActive(user)}
                      className={`p-2 rounded-xl text-xs font-bold transition-colors cursor-pointer border ${
                        user.is_active 
                          ? 'bg-slate-100 text-[#333333] hover:text-amber-700 border-slate-200' 
                          : 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20'
                      }`}
                      title={user.is_active ? 'Suspender acceso' : 'Reactivar acceso'}
                    >
                      {user.is_active ? <XCircle size={16} /> : <CheckCircle2 size={16} />}
                    </button>

                    <button
                      onClick={() => handleDelete(user)}
                      className="p-2 bg-slate-100 text-slate-600 hover:text-[#E53935] hover:bg-red-500/10 rounded-xl transition-colors cursor-pointer border border-slate-200"
                      title="Eliminar superusuario"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}
