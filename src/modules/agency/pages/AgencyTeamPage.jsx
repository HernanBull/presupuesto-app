import React, { useState, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  UserPlus, QrCode, ShieldCheck, KeyRound, PauseCircle, CheckCircle2,
  Trash2, RefreshCw, Loader2, Pencil, ChevronDown, ChevronUp,
  Search, X, SlidersHorizontal, Sparkles, Lock, AlertCircle, Users
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  AGENCY_MODULES,
  AGENCY_ROLE_LIST,
  AGENCY_ROLES,
  getRoleMeta,
  getRoleBadgeClass,
  getEffectiveModulesForUser
} from '../services/agencyRoles';
import {
  listAgencyTeamMembers,
  createAgencyTeamMember,
  updateAgencyTeamMember,
  regenerateAgencyMemberInvite,
  resetAgencyMemberPassword,
  toggleAgencyMemberActive,
  deleteAgencyMember,
  generateSafePassword
} from '../services/agencyTeamService';
import AgencyMemberQrModal from '../components/AgencyMemberQrModal';

const EXPIRY_OPTIONS = [
  { hours: 24, label: '24 horas' },
  { hours: 72, label: '3 días' },
  { hours: 168, label: '7 días' },
  { hours: 720, label: '30 días' }
];

function buildInitialOverrides(roleCode, existingPermissions = null) {
  const map = {};
  const defaults = new Set(AGENCY_ROLES[roleCode]?.modules || []);
  for (const mod of AGENCY_MODULES) {
    if (existingPermissions && typeof existingPermissions[mod.key] === 'boolean') {
      map[mod.key] = existingPermissions[mod.key];
    } else {
      map[mod.key] = defaults.has(mod.key);
    }
  }
  return map;
}

function diffPermissionsFromRole(roleCode, overridesMap) {
  if (roleCode === 'owner') return null;
  const defaults = new Set(AGENCY_ROLES[roleCode]?.modules || []);
  const diff = {};
  let hasDiff = false;
  for (const mod of AGENCY_MODULES) {
    const defVal = defaults.has(mod.key);
    const curVal = Boolean(overridesMap[mod.key]);
    if (curVal !== defVal) {
      diff[mod.key] = curVal;
      hasDiff = true;
    }
  }
  return hasDiff ? diff : null;
}

export default function AgencyTeamPage() {
  const { agency, sessionUser, isDark } = useOutletContext();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showMatrix, setShowMatrix] = useState(false);

  // Modal crear / editar
  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [useCustomPerms, setUseCustomPerms] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'dispatcher',
    inviteMode: 'set_password',
    expiryHours: 168,
    permissionsMap: buildInitialOverrides('dispatcher')
  });

  // Modal QR
  const [qrState, setQrState] = useState({
    open: false,
    member: null,
    token: '',
    expiresAt: '',
    mode: 'set_password'
  });
  const [regenerating, setRegenerating] = useState(false);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#0D1117] border-[#30363D]' : 'bg-[#F6F8FA] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';
  const inputCls = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390]'
    : 'bg-white border-[#D0D7DE] text-[#1F2328] placeholder-[#8C959F]';

  const loadMembers = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await listAgencyTeamMembers();
      setMigrationMissing(false);
      setMembers(data.members || []);
    } catch (err) {
      if (err.code === 'MIGRATION_REQUIRED') {
        setMigrationMissing(true);
      } else {
        setErrorMsg(err.message || 'No se pudo cargar el equipo.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMembers();
  }, [agency?.id]);

  const kpis = useMemo(() => {
    const total = members.length;
    const active = members.filter(m => m.is_active).length;
    const pendingQr = members.filter(m => m.is_active && m.has_pending_invite).length;
    const rolesCount = new Set(members.map(m => m.role)).size;
    return { total, active, pendingQr, rolesCount };
  }, [members]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter(m => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (statusFilter === 'active' && !m.is_active) return false;
      if (statusFilter === 'pending' && !(m.is_active && m.has_pending_invite)) return false;
      if (statusFilter === 'suspended' && m.is_active) return false;
      if (q) {
        const hay = `${m.full_name} ${m.email} ${m.phone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [members, search, roleFilter, statusFilter]);

  const openCreateModal = () => {
    setEditingMember(null);
    setUseCustomPerms(false);
    setForm({
      fullName: '',
      email: '',
      phone: '',
      role: 'dispatcher',
      inviteMode: 'set_password',
      expiryHours: 168,
      permissionsMap: buildInitialOverrides('dispatcher')
    });
    setFormOpen(true);
  };

  const openEditModal = (member) => {
    setEditingMember(member);
    const hasCustom = Boolean(member.permissions && Object.keys(member.permissions).length > 0);
    setUseCustomPerms(hasCustom);
    setForm({
      fullName: member.full_name || '',
      email: member.email || '',
      phone: member.phone || '',
      role: member.role || 'dispatcher',
      inviteMode: member.invite_mode || 'set_password',
      expiryHours: 168,
      permissionsMap: buildInitialOverrides(member.role || 'dispatcher', member.permissions)
    });
    setFormOpen(true);
  };

  const handleRolePick = (roleCode) => {
    setForm(prev => ({
      ...prev,
      role: roleCode,
      permissionsMap: buildInitialOverrides(roleCode)
    }));
    if (roleCode === 'owner') setUseCustomPerms(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.fullName.trim() || (!editingMember && !form.email.trim())) {
      toast.error('Completa los campos obligatorios.');
      return;
    }
    setSubmitting(true);
    try {
      const permissionsPayload = useCustomPerms
        ? diffPermissionsFromRole(form.role, form.permissionsMap)
        : null;

      if (editingMember) {
        const res = await updateAgencyTeamMember({
          id: editingMember.id,
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || null,
          role: form.role,
          permissions: permissionsPayload
        });
        toast.success(res.message || 'Trabajador actualizado.');
        setFormOpen(false);
        await loadMembers();
      } else {
        const res = await createAgencyTeamMember({
          fullName: form.fullName.trim(),
          email: form.email.trim().toLowerCase(),
          phone: form.phone.trim() || null,
          role: form.role,
          permissions: permissionsPayload,
          inviteMode: form.inviteMode,
          expiryHours: form.expiryHours
        });
        toast.success(res.message || 'Trabajador creado con QR.');
        setFormOpen(false);
        setQrState({
          open: true,
          member: res.member,
          token: res.inviteToken || '',
          expiresAt: res.inviteExpiresAt || '',
          mode: res.inviteMode || form.inviteMode
        });
        await loadMembers();
      }
    } catch (err) {
      toast.error(err.message || 'No se pudo guardar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegenerateInvite = async (member, mode = 'set_password', hours = 168) => {
    setRegenerating(true);
    try {
      const res = await regenerateAgencyMemberInvite({
        id: member.id,
        inviteMode: mode,
        expiryHours: hours
      });
      setQrState({
        open: true,
        member: res.member,
        token: res.inviteToken || '',
        expiresAt: res.inviteExpiresAt || '',
        mode: res.inviteMode || mode
      });
      toast.success(res.message || 'Nuevo QR generado.');
      await loadMembers();
    } catch (err) {
      toast.error(err.message || 'No se pudo regenerar el QR.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleResetPassword = async (member) => {
    const suggestion = generateSafePassword();
    const newPass = window.prompt(
      `Nueva contraseña manual para ${member.full_name} (${member.email}):`,
      suggestion
    );
    if (!newPass) return;
    if (newPass.length < 6) {
      toast.error('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    try {
      const res = await resetAgencyMemberPassword({ id: member.id, newPassword: newPass });
      try { await navigator.clipboard.writeText(newPass); } catch {}
      toast.success(`${res.message} (Copiada al portapapeles)`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleActive = async (member) => {
    const actionLabel = member.is_active ? 'suspender' : 'reactivar';
    if (!window.confirm(`¿Confirmas ${actionLabel} el acceso de ${member.full_name}?`)) return;
    try {
      const res = await toggleAgencyMemberActive({ id: member.id, isActive: !member.is_active });
      toast.success(res.message || 'Estado actualizado.');
      await loadMembers();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (member) => {
    if (!window.confirm(`¿Eliminar permanentemente a ${member.full_name} (${member.email}) y revocar su acceso?`)) return;
    try {
      const res = await deleteAgencyMember({ id: member.id });
      toast.success(res.message || 'Trabajador eliminado.');
      await loadMembers();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <ShieldCheck className="text-[#2F81F7]" size={24} />
            <span>Equipo & Roles</span>
          </h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Crea usuarios con roles específicos y entrega un código QR o enlace único para ingresar al portal de {agency?.name}.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={loadMembers}
            disabled={loading}
            className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${card}`}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Actualizar</span>
          </button>
          <button
            type="button"
            disabled={migrationMissing}
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <UserPlus size={15} />
            <span>Nuevo Trabajador / QR</span>
          </button>
        </div>
      </div>

      {/* Aviso si falta migración SQL */}
      {migrationMissing && (
        <div className={`p-4 rounded-2xl border flex items-start gap-3 ${isDark ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
          <AlertCircle size={18} className="shrink-0 mt-0.5 text-amber-500" />
          <div className="text-xs space-y-1">
            <p className="font-bold">Falta activar la migración de Equipo & QR en Supabase</p>
            <p>
              Ejecuta el archivo <code className="font-mono font-semibold">supabase/fase_agency_team_roles_qr.sql</code> en el SQL Editor de Supabase y luego pulsa <strong>Actualizar</strong>.
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className={`p-3.5 rounded-2xl border text-xs flex items-center gap-2 ${isDark ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
          <AlertCircle size={15} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`p-4 rounded-2xl border ${card}`}>
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>Equipo Total</p>
          <p className="text-2xl font-black mt-1 tabular-nums">{kpis.total}</p>
        </div>
        <div className={`p-4 rounded-2xl border ${card}`}>
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>Activos</p>
          <p className="text-2xl font-black mt-1 tabular-nums text-emerald-500">{kpis.active}</p>
        </div>
        <div className={`p-4 rounded-2xl border ${card}`}>
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>QR Pendientes</p>
          <p className="text-2xl font-black mt-1 tabular-nums text-[#2F81F7]">{kpis.pendingQr}</p>
        </div>
        <div className={`p-4 rounded-2xl border ${card}`}>
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>Roles en Uso</p>
          <p className="text-2xl font-black mt-1 tabular-nums">{kpis.rolesCount}</p>
        </div>
      </div>

      {/* Filtros */}
      <div className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row gap-2.5 ${card}`}>
        <div className="relative flex-1">
          <Search size={15} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por nombre, correo o teléfono..."
            className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs ${inputCls}`}
          />
        </div>
        <select
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value)}
          className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${inputCls}`}
        >
          <option value="all">Todos los roles</option>
          {AGENCY_ROLE_LIST.map(r => (
            <option key={r.code} value={r.code}>{r.label}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${inputCls}`}
        >
          <option value="all">Todos los estados</option>
          <option value="active">Activos</option>
          <option value="pending">QR pendiente</option>
          <option value="suspended">Suspendidos</option>
        </select>
      </div>

      {/* Listado de miembros */}
      <div className="space-y-2.5">
        {loading ? (
          <div className={`p-10 rounded-2xl border text-center ${card}`}>
            <Loader2 size={24} className="animate-spin mx-auto text-[#2F81F7]" />
            <p className={`text-xs mt-2 ${muted}`}>Cargando trabajadores...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className={`p-10 rounded-2xl border text-center space-y-2 ${card}`}>
            <Users size={28} className={`mx-auto ${muted}`} />
            <p className="text-sm font-bold">No hay trabajadores con esos filtros</p>
            <p className={`text-xs ${muted}`}>
              Pulsa <strong>Nuevo Trabajador / QR</strong> para agregar un despachador, supervisor, soporte o contador.
            </p>
          </div>
        ) : (
          filtered.map(m => {
            const roleMeta = getRoleMeta(m.role);
            const effMods = getEffectiveModulesForUser(m.role, m.permissions);
            const isSelf = sessionUser?.id === m.id;
            const hasCustom = Boolean(m.permissions && Object.keys(m.permissions).length > 0);
            const lastSeen = m.last_login_at
              ? new Date(m.last_login_at).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })
              : 'Sin ingresos aún';

            return (
              <div
                key={m.id}
                className={`p-4 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${card}`}
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm">{m.full_name}</span>
                    {isSelf && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sub}`}>Tú</span>
                    )}
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${getRoleBadgeClass(m.role, isDark)}`}>
                      {roleMeta.label}
                    </span>
                    {hasCustom && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${sub}`}>
                        Permisos ajustados
                      </span>
                    )}
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      m.is_active
                        ? isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : isDark ? 'bg-slate-600/20 text-slate-300 border-slate-500/30' : 'bg-slate-100 text-slate-600 border-slate-300'
                    }`}>
                      {m.is_active ? 'Activo' : 'Suspendido'}
                    </span>
                    {m.is_active && m.has_pending_invite && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${isDark ? 'bg-[#2F81F7]/15 text-[#58A6FF] border-[#2F81F7]/30' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>
                        <QrCode size={10} />
                        QR pendiente
                      </span>
                    )}
                    {m.is_active && m.invite_expired && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                        QR vencido
                      </span>
                    )}
                  </div>
                  <p className={`text-xs font-mono truncate ${muted}`}>
                    {m.email}{m.phone ? ` · ${m.phone}` : ''}
                  </p>
                  <p className={`text-[11px] ${muted}`}>
                    Último ingreso: <strong className={isDark ? 'text-[#E6EDF3]' : 'text-[#1F2328]'}>{lastSeen}</strong> · Acceso a {effMods.length} módulos
                  </p>
                </div>

                {/* Acciones */}
                <div className="flex items-center gap-1.5 flex-wrap lg:justify-end">
                  <button
                    type="button"
                    disabled={!m.is_active}
                    onClick={() => setQrState({
                      open: true,
                      member: m,
                      token: '',
                      expiresAt: m.invite_expires_at || '',
                      mode: m.invite_mode || 'set_password'
                    })}
                    className="px-3 py-1.5 rounded-xl bg-[#2F81F7]/15 hover:bg-[#2F81F7]/25 text-[#2F81F7] border border-[#2F81F7]/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    title="Ver o regenerar QR y enlace"
                  >
                    <QrCode size={14} />
                    <span>QR / Enlace</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(m)}
                    className={`p-2 rounded-xl border cursor-pointer ${sub}`}
                    title="Editar rol y permisos"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResetPassword(m)}
                    className={`p-2 rounded-xl border cursor-pointer ${sub}`}
                    title="Cambiar contraseña manualmente"
                  >
                    <KeyRound size={14} />
                  </button>
                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(m)}
                        className={`p-2 rounded-xl border cursor-pointer ${sub}`}
                        title={m.is_active ? 'Suspender y revocar QR' : 'Reactivar acceso'}
                      >
                        {m.is_active ? <PauseCircle size={14} className="text-amber-500" /> : <CheckCircle2 size={14} className="text-emerald-500" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(m)}
                        className={`p-2 rounded-xl border cursor-pointer ${sub}`}
                        title="Eliminar trabajador"
                      >
                        <Trash2 size={14} className="text-slate-500" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Matriz de Roles colapsable */}
      <div className={`rounded-2xl border overflow-hidden ${card}`}>
        <button
          type="button"
          onClick={() => setShowMatrix(v => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left cursor-pointer"
        >
          <span className="text-xs font-black uppercase tracking-wider flex items-center gap-2">
            <SlidersHorizontal size={14} className="text-[#2F81F7]" />
            <span>Matriz de Permisos por Rol</span>
          </span>
          {showMatrix ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        {showMatrix && (
          <div className={`overflow-x-auto border-t ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
            <table className="w-full text-xs">
              <thead>
                <tr className={sub}>
                  <th className="text-left px-4 py-2.5 font-bold">Módulo</th>
                  {AGENCY_ROLE_LIST.map(r => (
                    <th key={r.code} className="px-3 py-2.5 font-bold text-center whitespace-nowrap">{r.shortLabel}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {AGENCY_MODULES.map(mod => (
                  <tr key={mod.key} className={`border-t ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
                    <td className="px-4 py-2 font-medium whitespace-nowrap">{mod.label}</td>
                    {AGENCY_ROLE_LIST.map(r => {
                      const allowed = r.modules.includes(mod.key);
                      return (
                        <td key={r.code} className="px-3 py-2 text-center">
                          {allowed ? (
                            <CheckCircle2 size={14} className="inline text-emerald-500" />
                          ) : (
                            <span className={muted}>—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Crear / Editar Trabajador */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className={`w-full max-w-2xl rounded-3xl border shadow-2xl overflow-hidden max-h-[92vh] flex flex-col ${card}`}>
            <div className={`px-5 py-4 border-b flex items-center justify-between ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
              <div>
                <h2 className="font-black text-base">
                  {editingMember ? `Editar a ${editingMember.full_name}` : 'Nuevo Trabajador con Acceso QR'}
                </h2>
                <p className={`text-xs mt-0.5 ${muted}`}>
                  {editingMember
                    ? 'Actualiza sus datos, rol base o permisos personalizados.'
                    : 'Al crear el usuario se generará automáticamente su código QR y enlace.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className={`p-2 rounded-xl border cursor-pointer ${sub}`}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-5 overflow-y-auto">
              {/* Datos básicos */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`text-[11px] font-bold block mb-1 ${muted}`}>Nombre completo *</label>
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={e => setForm(p => ({ ...p, fullName: e.target.value }))}
                    placeholder="Ej. María Rodríguez"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`text-[11px] font-bold block mb-1 ${muted}`}>Teléfono WhatsApp (opcional)</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={e => setForm(p => ({ ...p, phone: e.target.value }))}
                    placeholder="0424-1234567"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${inputCls}`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={`text-[11px] font-bold block mb-1 ${muted}`}>Correo electrónico de acceso *</label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingMember)}
                    value={form.email}
                    onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
                    placeholder="despacho1@tuagencia.com"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm disabled:opacity-60 ${inputCls}`}
                  />
                </div>
              </div>

              {/* Selector visual de Rol */}
              <div className="space-y-2">
                <label className={`text-[11px] font-black uppercase tracking-wider block ${muted}`}>
                  Rol del trabajador
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {AGENCY_ROLE_LIST.map(r => {
                    const active = form.role === r.code;
                    return (
                      <button
                        key={r.code}
                        type="button"
                        onClick={() => handleRolePick(r.code)}
                        className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2F81F7] bg-[#2F81F7]/10'
                            : sub
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{r.label}</span>
                          <span className={`w-2.5 h-2.5 rounded-full border ${active ? 'bg-[#2F81F7] border-[#2F81F7]' : 'border-slate-400'}`} />
                        </div>
                        <p className={`text-[10px] leading-snug mt-1 ${muted}`}>{r.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Permisos personalizados opcionales */}
              {form.role !== 'owner' && (
                <div className={`p-3.5 rounded-2xl border space-y-3 ${sub}`}>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-xs font-bold flex items-center gap-2">
                      <SlidersHorizontal size={14} className="text-[#2F81F7]" />
                      <span>Personalizar permisos por módulo</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={useCustomPerms}
                      onChange={e => setUseCustomPerms(e.target.checked)}
                      className="w-4 h-4 accent-[#2F81F7] cursor-pointer"
                    />
                  </label>
                  {useCustomPerms && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                      {AGENCY_MODULES.map(mod => (
                        <label
                          key={mod.key}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-semibold cursor-pointer ${card}`}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(form.permissionsMap[mod.key])}
                            onChange={e => setForm(prev => ({
                              ...prev,
                              permissionsMap: {
                                ...prev.permissionsMap,
                                [mod.key]: e.target.checked
                              }
                            }))}
                            className="accent-[#2F81F7]"
                          />
                          <span className="truncate">{mod.label}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Configuración del QR (solo al crear) */}
              {!editingMember && (
                <div className={`p-4 rounded-2xl border space-y-3 ${sub}`}>
                  <p className={`text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 ${muted}`}>
                    <QrCode size={13} className="text-[#2F81F7]" />
                    <span>Configuración de ingreso por QR / Enlace</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setForm(p => ({ ...p, inviteMode: 'set_password' }))}
                      className={`p-3 rounded-xl border text-left cursor-pointer ${
                        form.inviteMode === 'set_password' ? 'border-[#2F81F7] bg-[#2F81F7]/10' : card
                      }`}
                    >
                      <p className="text-xs font-bold flex items-center gap-1.5">
                        <Lock size={13} className="text-[#2F81F7]" />
                        <span>Crear clave propia</span>
                      </p>
                      <p className={`text-[10px] mt-1 ${muted}`}>Recomendado. Un solo uso; el trabajador fija su contraseña al escanear.</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm(p => ({ ...p, inviteMode: 'quick_qr' }))}
                      className={`p-3 rounded-xl border text-left cursor-pointer ${
                        form.inviteMode === 'quick_qr' ? 'border-emerald-500 bg-emerald-500/10' : card
                      }`}
                    >
                      <p className="text-xs font-bold flex items-center gap-1.5">
                        <Sparkles size={13} className="text-emerald-500" />
                        <span>Acceso rápido (1 escaneo)</span>
                      </p>
                      <p className={`text-[10px] mt-1 ${muted}`}>Ideal para teléfonos de turno. Entra directo sin escribir contraseña.</p>
                    </button>
                  </div>

                  <div>
                    <label className={`text-[11px] font-bold block mb-1 ${muted}`}>Vigencia del código QR</label>
                    <select
                      value={form.expiryHours}
                      onChange={e => setForm(p => ({ ...p, expiryHours: Number(e.target.value) }))}
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${inputCls}`}
                    >
                      {EXPIRY_OPTIONS.map(o => (
                        <option key={o.hours} value={o.hours}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className={`px-4 py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${sub}`}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <Loader2 size={15} className="animate-spin" /> : (editingMember ? <CheckCircle2 size={15} /> : <QrCode size={15} />)}
                  <span>{editingMember ? 'Guardar Cambios' : 'Crear y Generar QR'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal QR */}
      <AgencyMemberQrModal
        isOpen={qrState.open}
        onClose={() => setQrState(prev => ({ ...prev, open: false }))}
        agency={agency}
        member={qrState.member}
        inviteToken={qrState.token}
        inviteExpiresAt={qrState.expiresAt}
        inviteMode={qrState.mode}
        isDark={isDark}
        onRegenerate={handleRegenerateInvite}
        regenerating={regenerating}
      />
    </div>
  );
}
