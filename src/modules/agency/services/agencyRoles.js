// Fuente única de verdad para Roles y Permisos (RBAC) del Portal de Agencia

export const AGENCY_MODULES = [
  { key: 'dashboard', label: 'Panel Operativo', path: '/agencia/dashboard' },
  { key: 'despacho', label: 'Despacho en Vivo', path: '/agencia/despacho' },
  { key: 'flota', label: 'Flota (Moto / Carro)', path: '/agencia/flota' },
  { key: 'alcance', label: 'Alcance & Mapa', path: '/agencia/alcance' },
  { key: 'tarifas', label: 'Tarifas y Zonas', path: '/agencia/tarifas' },
  { key: 'reportes', label: 'Reportes & Caja', path: '/agencia/reportes' },
  { key: 'finanzas', label: 'Fórmula, SENIAT & Folio', path: '/agencia/finanzas' },
  { key: 'comunicacion', label: 'Canal de Comunicación', path: '/agencia/comunicacion' },
  { key: 'mensajes', label: 'Bandeja Flota', path: '/agencia/mensajes' },
  { key: 'auditoria', label: 'Auditoría Tickets', path: '/agencia/auditoria' },
  { key: 'equipo', label: 'Equipo & Roles (QR)', path: '/agencia/equipo' }
];

export const ALL_MODULE_KEYS = AGENCY_MODULES.map(m => m.key);

export const AGENCY_ROLES = {
  owner: {
    code: 'owner',
    label: 'Dueño / Admin',
    shortLabel: 'Dueño',
    description: 'Control total de la agencia, finanzas, tarifas y creación de usuarios con QR.',
    defaultRoute: '/agencia/dashboard',
    badgeClassDark: 'bg-[#2F81F7]/15 text-[#58A6FF] border-[#2F81F7]/30',
    badgeClassLight: 'bg-blue-50 text-blue-700 border-blue-200',
    accent: 'blue',
    modules: [...ALL_MODULE_KEYS]
  },
  supervisor: {
    code: 'supervisor',
    label: 'Supervisor de Flota',
    shortLabel: 'Supervisor',
    description: 'Supervisa despacho, flota, cobertura, reportes y atención a repartidores.',
    defaultRoute: '/agencia/dashboard',
    badgeClassDark: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    badgeClassLight: 'bg-teal-50 text-teal-700 border-teal-200',
    accent: 'teal',
    modules: ['dashboard', 'despacho', 'flota', 'alcance', 'reportes', 'comunicacion', 'mensajes', 'auditoria']
  },
  dispatcher: {
    code: 'dispatcher',
    label: 'Despachador',
    shortLabel: 'Despacho',
    description: 'Asigna carreras en vivo, consulta la flota y atiende mensajes de motorizados.',
    defaultRoute: '/agencia/despacho',
    badgeClassDark: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    badgeClassLight: 'bg-amber-50 text-amber-700 border-amber-200',
    accent: 'amber',
    modules: ['dashboard', 'despacho', 'flota', 'alcance', 'mensajes']
  },
  support: {
    code: 'support',
    label: 'Soporte / Atención',
    shortLabel: 'Soporte',
    description: 'Atiende incidencias de repartidores, revisa tickets y gestiona comunicados.',
    defaultRoute: '/agencia/mensajes',
    badgeClassDark: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    badgeClassLight: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    accent: 'emerald',
    modules: ['dashboard', 'comunicacion', 'mensajes', 'auditoria']
  },
  finance: {
    code: 'finance',
    label: 'Finanzas / Contador',
    shortLabel: 'Finanzas',
    description: 'Acceso a tarifas, reportes de caja, fórmula, SENIAT, folio y expediente legal.',
    defaultRoute: '/agencia/finanzas',
    badgeClassDark: 'bg-slate-500/20 text-slate-200 border-slate-400/30',
    badgeClassLight: 'bg-slate-100 text-slate-700 border-slate-300',
    accent: 'slate',
    modules: ['dashboard', 'tarifas', 'reportes', 'finanzas']
  },
  viewer: {
    code: 'viewer',
    label: 'Auditor / Consulta',
    shortLabel: 'Auditor',
    description: 'Consulta operativa de reportes y auditoría de tickets sin gestión de equipo.',
    defaultRoute: '/agencia/reportes',
    badgeClassDark: 'bg-slate-600/25 text-[#9DA7B3] border-[#30363D]',
    badgeClassLight: 'bg-slate-50 text-slate-600 border-slate-200',
    accent: 'slate',
    modules: ['dashboard', 'reportes', 'auditoria']
  }
};

export const AGENCY_ROLE_LIST = Object.values(AGENCY_ROLES);

export function getRoleMeta(roleCode) {
  return AGENCY_ROLES[roleCode] || AGENCY_ROLES.dispatcher;
}

export function getDefaultRouteForRole(roleCode, permissions = null) {
  const meta = getRoleMeta(roleCode);
  const defaultMod = AGENCY_MODULES.find(m => m.path === meta.defaultRoute);
  if (!defaultMod || hasAgencyPermission({ role: roleCode, permissions }, defaultMod.key)) {
    return meta.defaultRoute;
  }
  const firstAllowed = AGENCY_MODULES.find(m => hasAgencyPermission({ role: roleCode, permissions }, m.key));
  return firstAllowed ? firstAllowed.path : '/agencia/dashboard';
}

export function hasAgencyPermission(sessionUser, moduleKey) {
  if (!sessionUser) return false;
  const roleCode = sessionUser.role || 'owner';
  if (roleCode === 'owner') return true;
  if (!moduleKey) return true;

  const custom = sessionUser.permissions;
  if (custom && typeof custom === 'object' && typeof custom[moduleKey] === 'boolean') {
    return custom[moduleKey];
  }

  const meta = AGENCY_ROLES[roleCode];
  if (!meta) return false;
  return meta.modules.includes(moduleKey);
}

export function getEffectiveModulesForUser(roleCode, permissions = null) {
  if (roleCode === 'owner') return [...ALL_MODULE_KEYS];
  const base = new Set((AGENCY_ROLES[roleCode]?.modules) || []);
  if (permissions && typeof permissions === 'object') {
    for (const key of ALL_MODULE_KEYS) {
      if (typeof permissions[key] === 'boolean') {
        if (permissions[key]) base.add(key);
        else base.delete(key);
      }
    }
  }
  return Array.from(base);
}

export function getRoleBadgeClass(roleCode, isDark = false) {
  const meta = getRoleMeta(roleCode);
  return isDark ? meta.badgeClassDark : meta.badgeClassLight;
}

export function formatModuleListShort(modules = []) {
  return modules
    .map(k => AGENCY_MODULES.find(m => m.key === k)?.label?.split(' ')[0] || k)
    .slice(0, 4)
    .join(', ') + (modules.length > 4 ? ` +${modules.length - 4}` : '');
}
