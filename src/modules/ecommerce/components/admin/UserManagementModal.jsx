// ==============================================================================
// AXONMARKET — Centro de Control Maestro: Personal & Usuarios (Vitrina Digital)
// ==============================================================================

import React, { useState, useEffect } from 'react';
import {
  UserPlus,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  ShieldCheck,
  CheckSquare,
  Square,
  Crown,
  KeyRound,
  X,
  Smartphone
} from 'lucide-react';
import { authService, ROLE_PERMISSIONS, PERMISSION_DEFINITIONS } from '../../services/authService';
import ChangeMasterPinModal from './ChangeMasterPinModal';
import toast from 'react-hot-toast';

const PRESET_AVATAR_COLORS = [
  '#FF6B00', // Radiant Orange
  '#D97706', // Gold / Amber
  '#0284C7', // Sky Blue
  '#EC4899', // Pink
  '#10B981', // Emerald
  '#8B5CF6', // Purple
  '#EF4444', // Red
  '#6366F1'  // Indigo
];

// Filtrar exclusivamente funciones de Vitrina Digital (sin opciones de caja registradora, turnos ni POS)
const VITRINA_PERMISSIONS = PERMISSION_DEFINITIONS.filter(
  p =>
    !p.key.startsWith('pos:') &&
    !p.key.startsWith('cash:') &&
    !p.key.startsWith('fiscal:') &&
    p.key !== 'registers:manage'
).map(p =>
  p.key === 'users:manage'
    ? { ...p, description: 'Registrar empacadores y asignar PINes' }
    : p
);

const VITRINA_PERMISSION_KEYS = new Set(VITRINA_PERMISSIONS.map(p => p.key));

export default function UserManagementModal({ isOpen, onClose }) {
  const [users, setUsers] = useState([]);

  // Sub-modal para cambio de PIN maestro / 2FA
  const [isChangePinOpen, setIsChangePinOpen] = useState(false);
  const [pinModalView, setPinModalView] = useState('change'); // 'change' | 'setup_2fa'

  // Sub-modal para Crear / Editar Empleado (Único rol predeterminado: Empacador / PICKER)
  const [isUserFormOpen, setIsUserFormOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState(null);
  const [formData, setFormData] = useState({
    fullName: '',
    username: '',
    role: 'PICKER',
    pinCode: '',
    email: '',
    avatarColor: '#FF6B00',
    customPermissions: ROLE_PERMISSIONS.PICKER
  });
  const [showFormPin, setShowFormPin] = useState(false);

  // Visibilidad de PINes en la tabla
  const [revealedPins, setRevealedPins] = useState({});

  useEffect(() => {
    if (isOpen) {
      loadData();
    }
  }, [isOpen]);

  const loadData = async () => {
    const uList = await authService.getUsers();
    setUsers(uList);
  };

  if (!isOpen) return null;

  const togglePinReveal = (userId) => {
    setRevealedPins(prev => ({ ...prev, [userId]: !prev[userId] }));
  };

  const openCreateUserModal = () => {
    setEditingUserId(null);
    setFormData({
      fullName: '',
      username: '',
      role: 'PICKER',
      pinCode: '',
      email: '',
      avatarColor: PRESET_AVATAR_COLORS[Math.floor(Math.random() * PRESET_AVATAR_COLORS.length)],
      customPermissions: [...ROLE_PERMISSIONS.PICKER]
    });
    setShowFormPin(false);
    setIsUserFormOpen(true);
  };

  const openEditUserModal = (u) => {
    const rawPerms = Array.isArray(u.customPermissions)
      ? u.customPermissions
      : (ROLE_PERMISSIONS[u.role] || ROLE_PERMISSIONS.PICKER);
    const cleanPerms = rawPerms.filter(k => VITRINA_PERMISSION_KEYS.has(k));

    setEditingUserId(u.id);
    setFormData({
      fullName: u.fullName,
      username: u.username,
      role: 'PICKER',
      pinCode: u.pinCode,
      email: u.email || '',
      avatarColor: u.avatarColor || '#FF6B00',
      customPermissions: cleanPerms.length > 0 ? cleanPerms : [...ROLE_PERMISSIONS.PICKER]
    });
    setShowFormPin(false);
    setIsUserFormOpen(true);
  };

  const togglePermission = (permKey) => {
    setFormData(prev => {
      const exists = prev.customPermissions.includes(permKey);
      const next = exists
        ? prev.customPermissions.filter(k => k !== permKey)
        : [...prev.customPermissions, permKey];
      return { ...prev, customPermissions: next };
    });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!formData.fullName.trim() || !formData.pinCode.trim()) {
      toast.error('Nombre y PIN de 4 dígitos son requeridos.');
      return;
    }

    const payload = {
      ...formData,
      role: 'PICKER',
      customPermissions: formData.customPermissions.filter(k => VITRINA_PERMISSION_KEYS.has(k))
    };

    try {
      if (editingUserId) {
        await authService.updateUser(editingUserId, payload);
        toast.success('Empleado actualizado correctamente.');
      } else {
        await authService.createUser(payload);
        toast.success('Nuevo empacador registrado con éxito.');
      }
      setIsUserFormOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Error al guardar usuario.');
    }
  };

  const handleDeleteUser = async (u) => {
    if (u.role === 'MASTER') {
      toast.error('No se puede eliminar al usuario Maestro.');
      return;
    }
    if (window.confirm(`¿Está seguro de eliminar al empleado "${u.fullName}"?`)) {
      try {
        await authService.deleteUser(u.id);
        toast.success('Empleado eliminado.');
        loadData();
      } catch (err) {
        toast.error(err.message);
      }
    }
  };

  const handleToggleStatus = async (u) => {
    if (u.role === 'MASTER') return;
    try {
      await authService.toggleUserStatus(u.id);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-white/10 w-full max-w-4xl overflow-hidden flex flex-col max-h-[94vh]">
        
        {/* CABECERA */}
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-100 dark:border-white/5 flex items-center justify-between bg-white dark:bg-zinc-900 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-orange-500/25">
              <ShieldCheck size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
                  Control Maestro: Personal & Usuarios
                </h2>
                <span className="bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 text-[10px] font-black uppercase px-2 py-0.5 rounded-full flex items-center gap-1 border border-amber-300 dark:border-amber-500/30 shrink-0">
                  👑 Axon Propietario
                </span>
              </div>
              <p className="text-[11px] text-slate-400 dark:text-zinc-400 truncate hidden sm:block">
                Gestión de empaquetadores, PINes táctiles y permisos de la vitrina digital
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0 ml-2"
          >
            <X size={18} />
          </button>
        </div>

        {/* CUERPO PRINCIPAL: PERSONAL & PINES */}
        <div className="p-3 sm:p-5 overflow-y-auto flex-1 space-y-4 custom-scrollbar">
          {/* Tarjeta de Seguridad del Propietario */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent border border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Crown size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                    PIN Maestro del Propietario
                  </h4>
                  <span className="bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                    🛡️ Protegido
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  Controla autorizaciones administrativas de tu tienda. Recuperable con contraseña o Google Authenticator.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => {
                  setPinModalView('setup_2fa');
                  setIsChangePinOpen(true);
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 border border-slate-200/80 dark:border-white/10 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap active:scale-95"
                title="Vincular o gestionar Google Authenticator (2FA)"
              >
                <Smartphone size={13} className="text-orange-500" />
                <span>Google Auth (2FA)</span>
              </button>

              <button
                onClick={() => {
                  setPinModalView('change');
                  setIsChangePinOpen(true);
                }}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-zinc-700 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs font-black shadow-2xs transition-all cursor-pointer whitespace-nowrap active:scale-95"
              >
                <KeyRound size={13} />
                <span>Cambiar PIN</span>
              </button>
            </div>
          </div>

          {/* Botón Registrar Nuevo Empleado */}
          <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
            <div>
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-wider">
                Personal Registrado ({users.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Asigna PINes individuales y permisos para tus empaquetadores de vitrina digital.
              </p>
            </div>

            <button
              onClick={openCreateUserModal}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-xs rounded-xl shadow-md shadow-orange-500/25 transition-all cursor-pointer active:scale-95"
            >
              <UserPlus size={15} />
              <span>+ Registrar Empleado</span>
            </button>
          </div>

          {/* VISTA MÓVIL: Tarjetas de Empleados */}
          <div className="grid grid-cols-1 gap-2.5 sm:hidden">
            {users.map(u => {
              const isMaster = u.role === 'MASTER';
              const activeVitrinaPerms = Array.isArray(u.customPermissions)
                ? u.customPermissions.filter(k => VITRINA_PERMISSION_KEYS.has(k))
                : ROLE_PERMISSIONS.PICKER;
              const permsCount = isMaster ? VITRINA_PERMISSIONS.length : activeVitrinaPerms.length;

              return (
                <div key={u.id} className="p-3.5 bg-white dark:bg-zinc-800/80 rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div 
                        className="w-8 h-8 rounded-xl flex items-center justify-center font-black text-white text-xs shrink-0 shadow-2xs"
                        style={{ backgroundColor: u.avatarColor || '#FF6B00' }}
                      >
                        {(u.fullName || 'U').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-slate-900 dark:text-white text-xs truncate flex items-center gap-1">
                          <span>{u.fullName}</span>
                          {isMaster && <span>👑</span>}
                        </h4>
                        <p className="text-[10px] text-slate-400 truncate">@{u.username}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => isMaster ? setIsChangePinOpen(true) : openEditUserModal(u)}
                        className="p-1.5 text-slate-400 hover:text-orange-500 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-500/10 transition-colors"
                        title="Editar Empleado"
                      >
                        <Edit2 size={14} />
                      </button>
                      {!isMaster && (
                        <button
                          onClick={() => handleDeleteUser(u)}
                          className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                          title="Eliminar Empleado"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-white/5 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                        isMaster 
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                          : 'bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-300'
                      }`}>
                        {isMaster ? 'Propietario' : 'Empacador'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-bold">
                        🛡️ {permsCount} funciones
                      </span>
                    </div>

                    {/* PIN Táctil */}
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-slate-400 font-semibold">PIN:</span>
                      {isMaster ? (
                        <span className="text-amber-600 dark:text-amber-400 font-mono font-bold text-[10px]">••••</span>
                      ) : (
                        <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-700/60 px-2 py-0.5 rounded-lg">
                          <span className="font-mono font-black text-slate-800 dark:text-white text-xs tracking-wider">
                            {revealedPins[u.id] ? u.pinCode : '••••'}
                          </span>
                          <button
                            onClick={() => togglePinReveal(u.id)}
                            className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
                          >
                            {revealedPins[u.id] ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* VISTA ESCRITORIO: Tabla de Personal */}
          <div className="hidden sm:block bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-zinc-800/40 border-b border-slate-100 dark:border-white/5 text-[10px] uppercase font-black tracking-wider text-slate-400">
                    <th className="py-3 px-4">Usuario</th>
                    <th className="py-3 px-4">Rol & Funciones</th>
                    <th className="py-3 px-4">PIN Táctil</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {users.map(u => {
                    const isMaster = u.role === 'MASTER';
                    const activeVitrinaPerms = Array.isArray(u.customPermissions)
                      ? u.customPermissions.filter(k => VITRINA_PERMISSION_KEYS.has(k))
                      : ROLE_PERMISSIONS.PICKER;
                    const permsCount = isMaster ? VITRINA_PERMISSIONS.length : activeVitrinaPerms.length;

                    return (
                      <tr key={u.id} className="hover:bg-slate-50/50 dark:hover:bg-zinc-800/30 transition-colors">
                        {/* USUARIO */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div 
                              className="w-8 h-8 rounded-xl flex items-center justify-center font-black text-white text-xs shrink-0 shadow-2xs"
                              style={{ backgroundColor: u.avatarColor || '#FF6B00' }}
                            >
                              {(u.fullName || 'U').charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                <span>{u.fullName}</span>
                                {isMaster && <span className="text-[10px]">👑</span>}
                              </div>
                              <p className="text-[11px] text-slate-400">@{u.username}</p>
                            </div>
                          </div>
                        </td>

                        {/* ROL & FUNCIONES */}
                        <td className="py-3 px-4">
                          <div className="space-y-0.5">
                            <span className={`inline-block text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                              isMaster 
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                : 'bg-pink-100 text-pink-800 dark:bg-pink-500/20 dark:text-pink-300'
                            }`}>
                              {isMaster ? 'Maestro / Propietario' : 'Empacador'}
                            </span>
                            <div className="text-[10px] text-slate-500 dark:text-zinc-400 font-bold flex items-center gap-1">
                              <span>🛡️</span>
                              <span>{isMaster ? `Acceso Total (${VITRINA_PERMISSIONS.length} funciones)` : `${permsCount} de ${VITRINA_PERMISSIONS.length} funciones`}</span>
                            </div>
                          </div>
                        </td>

                        {/* PIN TÁCTIL */}
                        <td className="py-3 px-4">
                          {isMaster ? (
                            <span className="text-amber-600 dark:text-amber-400 font-mono font-bold tracking-wider text-[11px]">
                              •••• (Confidencial)
                            </span>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-black text-slate-800 dark:text-white text-sm tracking-widest">
                                {revealedPins[u.id] ? u.pinCode : '••••'}
                              </span>
                              <button
                                onClick={() => togglePinReveal(u.id)}
                                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white"
                              >
                                {revealedPins[u.id] ? <EyeOff size={14} /> : <Eye size={14} />}
                              </button>
                            </div>
                          )}
                        </td>

                        {/* ESTADO */}
                        <td className="py-3 px-4">
                          <button
                            onClick={() => handleToggleStatus(u)}
                            disabled={isMaster}
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              u.isActive
                                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400'
                                : 'bg-slate-100 text-slate-400 dark:bg-zinc-800'
                            }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
                            {u.isActive ? 'Habilitado' : 'Inactivo'}
                          </button>
                        </td>

                        {/* ACCIONES */}
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => isMaster ? setIsChangePinOpen(true) : openEditUserModal(u)}
                              className="p-1.5 text-slate-400 hover:text-orange-500 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-500/10 transition-colors"
                              title="Editar Empleado"
                            >
                              <Edit2 size={15} />
                            </button>
                            {!isMaster && (
                              <button
                                onClick={() => handleDeleteUser(u)}
                                className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                                title="Eliminar Empleado"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* PIE DE PÁGINA */}
        <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-t border-slate-100 dark:border-white/5 bg-slate-50/70 dark:bg-zinc-950/40 flex items-center justify-between shrink-0">
          <p className="text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
            <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
            <span className="truncate">Sincronización instantánea con tu vitrina digital y despacho</span>
          </p>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200/80 hover:bg-slate-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 font-bold text-xs rounded-xl transition-colors cursor-pointer shrink-0 ml-2"
          >
            Cerrar
          </button>
        </div>

      </div>

      {/* SUB-MODAL: CAMBIAR / RECUPERAR PIN MAESTRO / 2FA */}
      <ChangeMasterPinModal
        isOpen={isChangePinOpen}
        onClose={() => setIsChangePinOpen(false)}
        onSuccess={() => loadData()}
        initialView={pinModalView}
      />

      {/* SUB-MODAL: FORMULARIO CREAR / EDITAR EMPLEADO (SOLO ROL EMPACADOR & PERMISOS DE VITRINA) */}
      {isUserFormOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-white/10 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-white/5 flex items-center justify-between">
              <h3 className="text-base font-black text-slate-800 dark:text-white">
                {editingUserId ? 'Editar Empleado' : 'Registrar Nuevo Empleado'}
              </h3>
              <button onClick={() => setIsUserFormOpen(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-5 overflow-y-auto space-y-4 flex-1 custom-scrollbar">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-zinc-300 block mb-1">Nombre Completo *</label>
                  <input
                    type="text"
                    required
                    value={formData.fullName}
                    onChange={e => setFormData({ ...formData, fullName: e.target.value })}
                    placeholder="Ej. Carlos Mendoza"
                    className="w-full bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-zinc-300 block mb-1">Nombre de Usuario (@)</label>
                  <input
                    type="text"
                    value={formData.username}
                    onChange={e => setFormData({ ...formData, username: e.target.value.toLowerCase().replace(/\s+/g, '_') })}
                    placeholder="carlos_empacador"
                    className="w-full bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-zinc-300 block mb-1">Rol Predeterminado</label>
                  <select
                    value="PICKER"
                    onChange={() => setFormData(prev => ({ ...prev, role: 'PICKER' }))}
                    className="w-full bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-sm font-bold text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                  >
                    <option value="PICKER">Empacador</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-zinc-300 block mb-1">PIN Táctil (4 dígitos) *</label>
                  <div className="relative">
                    <input
                      type={showFormPin ? 'text' : 'password'}
                      maxLength={6}
                      required
                      value={formData.pinCode}
                      onChange={e => setFormData({ ...formData, pinCode: e.target.value.replace(/\D/g, '') })}
                      placeholder="••••"
                      className="w-full bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-sm font-mono tracking-widest text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowFormPin(!showFormPin)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showFormPin ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-600 dark:text-zinc-300 block mb-1">Color de Avatar</label>
                  <div className="flex items-center gap-1.5 pt-1">
                    {PRESET_AVATAR_COLORS.map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setFormData({ ...formData, avatarColor: c })}
                        className={`w-6 h-6 rounded-full transition-transform ${formData.avatarColor === c ? 'scale-125 ring-2 ring-orange-500 ring-offset-1' : ''}`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* CHECKLIST DE FUNCIONES DE VITRINA DIGITAL */}
              <div className="pt-3 border-t border-slate-100 dark:border-white/5">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-black uppercase text-slate-600 dark:text-zinc-300">
                    Checklist de Funciones & Permisos ({formData.customPermissions.filter(k => VITRINA_PERMISSION_KEYS.has(k)).length} de {VITRINA_PERMISSIONS.length}):
                  </h4>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, customPermissions: VITRINA_PERMISSIONS.map(p => p.key) })}
                      className="text-[10px] font-bold text-orange-600 hover:underline"
                    >
                      Marcar Todos
                    </button>
                    <span className="text-slate-300">•</span>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, customPermissions: [] })}
                      className="text-[10px] font-bold text-slate-400 hover:underline"
                    >
                      Desmarcar
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {VITRINA_PERMISSIONS.map(perm => {
                    const isChecked = formData.customPermissions.includes(perm.key);
                    return (
                      <div
                        key={perm.key}
                        onClick={() => togglePermission(perm.key)}
                        className={`p-2 rounded-xl border flex items-start gap-2.5 cursor-pointer transition-all ${
                          isChecked 
                            ? 'bg-orange-50/60 dark:bg-orange-500/10 border-orange-200 dark:border-orange-500/30' 
                            : 'bg-slate-50/50 dark:bg-zinc-800/40 border-slate-100 dark:border-white/5 opacity-70'
                        }`}
                      >
                        <span className={`mt-0.5 ${isChecked ? 'text-orange-600' : 'text-slate-400'}`}>
                          {isChecked ? <CheckSquare size={16} /> : <Square size={16} />}
                        </span>
                        <div>
                          <p className="font-bold text-slate-800 dark:text-white leading-tight">{perm.label}</p>
                          <p className="text-[10px] text-slate-400">{perm.description}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-white/5 flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setIsUserFormOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-zinc-300 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-black bg-orange-500 hover:bg-orange-600 text-white shadow-md shadow-orange-500/25 cursor-pointer"
                >
                  {editingUserId ? 'Guardar Cambios' : 'Registrar Empleado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
