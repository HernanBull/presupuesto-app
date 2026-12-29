import React, { useState, useEffect } from 'react';
import {
  UserPlus, KeyRound, ShieldCheck, Copy, Check, Trash2,
  XCircle, CheckCircle2, Loader2, RefreshCw, Eye, EyeOff, Lock
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';

const ROLE_LABELS = {
  owner: 'Dueño / Presidente',
  dispatcher: 'Despachador',
  finance: 'Finanzas'
};

function generateStrongPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = 'Ax';
  for (let i = 0; i < 8; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out + '!';
}

export default function AgencyAccessManager({ agenciesProp = null }) {
  const [users, setUsers] = useState([]);
  const [agencies, setAgencies] = useState(agenciesProp || []);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [tableReady, setTableReady] = useState(true);
  const [showPassword, setShowPassword] = useState(true);
  const [copiedId, setCopiedId] = useState(null);
  const [lastCreated, setLastCreated] = useState(null);

  const [form, setForm] = useState({
    agencyId: '',
    fullName: '',
    email: '',
    password: generateStrongPassword(),
    phone: '',
    role: 'owner'
  });

  const superKey = localStorage.getItem('superadmin_key') || 'cac2003';
  const portalUrl = `${window.location.origin}/agencia/login`;

  useEffect(() => {
    if (Array.isArray(agenciesProp) && agenciesProp.length > 0) {
      setAgencies(agenciesProp);
      if (!form.agencyId) {
        const master = agenciesProp.find(a => a.is_master) || agenciesProp[0];
        if (master?.id) setForm(prev => ({ ...prev, agencyId: master.id }));
      }
    }
  }, [agenciesProp]);

  useEffect(() => {
    fetchAll();
  }, []);

  const fetchAll = async () => {
    setLoading(true);
    try {
      if (!agenciesProp || agenciesProp.length === 0) {
        const { data: agData } = await supabase
          .from('delivery_agencies')
          .select('id, name, code, is_master, is_active')
          .order('is_master', { ascending: false })
          .order('name', { ascending: true });
        if (agData && agData.length > 0) {
          setAgencies(agData);
          if (!form.agencyId) {
            setForm(prev => ({ ...prev, agencyId: agData[0].id }));
          }
        }
      }

      const { data: uData, error: uErr } = await supabase
        .from('delivery_agency_users')
        .select('*, delivery_agencies(name, code)')
        .order('created_at', { ascending: false });

      if (uErr) {
        setTableReady(false);
        setUsers([]);
      } else {
        setTableReady(true);
        setUsers(uData || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const callEdge = async (payload) => {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    const res = await fetch(`${supabaseUrl}/functions/v1/manage-agency-user`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${anonKey}`
      },
      body: JSON.stringify({ ...payload, superKey })
    });
    const data = await res.json().catch(() => ({}));
    if (!data?.success) {
      throw new Error(data?.error || 'Error llamando a la Edge Function manage-agency-user.');
    }
    return data;
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!form.agencyId || !form.fullName.trim() || !form.email.trim() || !form.password) {
      toast.error('Completa agencia, nombre, correo y contraseña.');
      return;
    }
    setSubmitting(true);
    try {
      const agencyName = agencies.find(a => a.id === form.agencyId)?.name || 'Agencia';
      const data = await callEdge({
        action: 'create',
        agencyId: form.agencyId,
        fullName: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        phone: form.phone.trim() || null,
        role: form.role
      });

      setLastCreated({
        email: form.email.trim().toLowerCase(),
        password: form.password,
        agencyName,
        fullName: form.fullName.trim()
      });

      toast.success(data.message || 'Usuario de agencia creado correctamente.');
      setForm(prev => ({
        ...prev,
        fullName: '',
        email: '',
        phone: '',
        password: generateStrongPassword()
      }));
      await fetchAll();
    } catch (err) {
      toast.error(err.message || 'No se pudo crear el usuario.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (user) => {
    const newPass = window.prompt(`Nueva contraseña para ${user.full_name} (${user.email}):`, generateStrongPassword());
    if (!newPass) return;
    if (newPass.length < 6) {
      toast.error('Mínimo 6 caracteres.');
      return;
    }
    try {
      await callEdge({
        action: 'reset_password',
        authUserId: user.auth_user_id,
        newPassword: newPass
      });
      setLastCreated({
        email: user.email,
        password: newPass,
        agencyName: user.delivery_agencies?.name || 'Agencia',
        fullName: user.full_name
      });
      toast.success('Contraseña actualizada.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleActive = async (user) => {
    try {
      await callEdge({
        action: 'toggle_active',
        id: user.id,
        authUserId: user.auth_user_id,
        isActive: !user.is_active
      });
      toast.success(user.is_active ? 'Acceso suspendido.' : 'Acceso reactivado.');
      await fetchAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (user) => {
    if (!window.confirm(`¿Revocar permanentemente el acceso de "${user.full_name}" (${user.email})?`)) return;
    try {
      await callEdge({
        action: 'delete',
        id: user.id,
        authUserId: user.auth_user_id
      });
      toast.success('Usuario eliminado.');
      await fetchAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const copyCredentials = (cred, keyId) => {
    const text = `🚚 Acceso al Portal de Agencia AxonMarket\n🏢 Agencia: ${cred.agencyName}\n🔗 Enlace: ${portalUrl}\n📧 Correo: ${cred.email}\n🔑 Contraseña: ${cred.password}\n\n(Guarda estos datos de forma segura)`;
    navigator.clipboard.writeText(text);
    setCopiedId(keyId);
    toast.success('Credenciales copiadas para enviar por WhatsApp');
    setTimeout(() => setCopiedId(null), 2500);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl border border-blue-200">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-black text-slate-900 uppercase tracking-wide">
                Accesos Web de Agencias
              </h2>
              <span className="bg-emerald-50 text-emerald-700 text-[10px] font-black px-2.5 py-0.5 rounded-full border border-emerald-200 uppercase tracking-wider">
                Solo SuperAdmin
              </span>
            </div>
            <p className="text-slate-600 text-xs sm:text-sm mt-0.5">
              Crea usuarios especiales de agencias de delivery para entrar en <code className="font-mono text-blue-600">/agencia/login</code>. Nadie puede registrarse por su cuenta.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={fetchAll}
          className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-slate-200 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Actualizar</span>
        </button>
      </div>

      {!tableReady && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-800">
          ⚠️ Ejecuta primero <code className="font-mono">supabase/fase_agency_portal.sql</code> en Supabase SQL Editor y despliega la Edge Function <code className="font-mono">manage-agency-user</code>.
        </div>
      )}

      {/* Últimas credenciales creadas (listo para copiar) */}
      {lastCreated && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs space-y-1 text-emerald-900">
            <p className="font-black uppercase tracking-wider text-emerald-700">
              ✅ Acceso listo para entregar — {lastCreated.agencyName}
            </p>
            <p className="font-mono">
              Correo: <b>{lastCreated.email}</b> · Clave: <b>{lastCreated.password}</b>
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyCredentials(lastCreated, 'last')}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            {copiedId === 'last' ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedId === 'last' ? 'Copiado' : 'Copiar para WhatsApp'}</span>
          </button>
        </div>
      )}

      {/* Formulario de creación */}
      <form onSubmit={handleCreateUser} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-2">
          <UserPlus size={15} className="text-blue-600" />
          <span>Crear Usuario Especial de Agencia</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Agencia Asignada *</label>
            <select
              required
              value={form.agencyId}
              onChange={e => setForm({ ...form, agencyId: e.target.value })}
              className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 cursor-pointer"
            >
              <option value="">Selecciona una agencia...</option>
              {agencies.map(a => (
                <option key={a.id} value={a.id}>{a.name}{a.code ? ` (${a.code})` : ''}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Nombre Completo *</label>
            <input
              type="text"
              required
              placeholder="Ej. Carlos Mendoza"
              value={form.fullName}
              onChange={e => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Rol en la Agencia</label>
            <select
              value={form.role}
              onChange={e => setForm({ ...form, role: e.target.value })}
              className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 cursor-pointer"
            >
              <option value="owner">Dueño / Presidente</option>
              <option value="dispatcher">Despachador</option>
              <option value="finance">Finanzas</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Correo de Acceso *</label>
            <input
              type="email"
              required
              placeholder="agencia@correo.com"
              value={form.email}
              onChange={e => setForm({ ...form, email: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Contraseña Inicial *</label>
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={form.password}
                  onChange={e => setForm({ ...form, password: e.target.value })}
                  className="w-full pl-3 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(p => !p)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setForm(prev => ({ ...prev, password: generateStrongPassword() }))}
                className="px-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-[11px] font-bold cursor-pointer shrink-0"
                title="Generar otra clave"
              >
                <RefreshCw size={14} />
              </button>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Teléfono (opcional)</label>
            <input
              type="text"
              placeholder="0424-1234567"
              value={form.phone}
              onChange={e => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || !form.agencyId}
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
            <span>Crear Acceso de Agencia</span>
          </button>
        </div>
      </form>

      {/* Lista de usuarios creados */}
      <div className="space-y-3">
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-600">
          Usuarios Autorizados ({users.length})
        </h3>
        {loading ? (
          <div className="py-8 text-center"><Loader2 size={22} className="animate-spin mx-auto text-blue-600" /></div>
        ) : users.length === 0 ? (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center text-slate-500 text-sm">
            Aún no has creado usuarios especiales de agencias.
          </div>
        ) : (
          <div className="space-y-2.5">
            {users.map(u => (
              <div
                key={u.id}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm">{u.full_name}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      u.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-200 text-slate-600 border-slate-300'
                    }`}>
                      {u.is_active ? 'Activo' : 'Suspendido'}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      {u.delivery_agencies?.name || 'Agencia'}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-600 mt-1 truncate">
                    {u.email}{u.phone ? ` · ${u.phone}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => handleResetPassword(u)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    title="Cambiar contraseña"
                  >
                    <KeyRound size={13} />
                    <span>Nueva Clave</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(u)}
                    className="p-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-600 cursor-pointer"
                    title={u.is_active ? 'Suspender acceso' : 'Reactivar acceso'}
                  >
                    {u.is_active ? <XCircle size={15} /> : <CheckCircle2 size={15} className="text-emerald-600" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(u)}
                    className="p-2 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl text-red-600 cursor-pointer"
                    title="Eliminar usuario"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
