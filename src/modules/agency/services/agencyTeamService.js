import { supabase } from '../../../supabaseClient';
import { getRoleMeta } from './agencyRoles';

function getEdgeUrl() {
  const base = import.meta.env.VITE_SUPABASE_URL || '';
  return `${base}/functions/v1/manage-agency-team`;
}

async function callTeamEdge(payload, { requireAuth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

  if (requireAuth) {
    const { data: sessData } = await supabase.auth.getSession();
    const accessToken = sessData?.session?.access_token;
    if (!accessToken) {
      throw new Error('Tu sesión ha expirado. Vuelve a iniciar sesión.');
    }
    headers.Authorization = `Bearer ${accessToken}`;
  } else if (anonKey) {
    headers.Authorization = `Bearer ${anonKey}`;
  }

  const res = await fetch(getEdgeUrl(), {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) {
    const err = new Error(data?.error || `Error de servidor (${res.status}).`);
    err.code = data?.code || null;
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function listAgencyTeamMembers() {
  return callTeamEdge({ action: 'list_team' });
}

export async function createAgencyTeamMember({
  fullName,
  email,
  phone,
  role,
  permissions,
  inviteMode = 'set_password',
  expiryHours = 168,
  password = ''
}) {
  return callTeamEdge({
    action: 'create_member',
    fullName,
    email,
    phone,
    role,
    permissions,
    inviteMode,
    expiryHours,
    ...(password ? { password } : {})
  });
}

export async function updateAgencyTeamMember({ id, fullName, phone, role, permissions }) {
  return callTeamEdge({
    action: 'update_member',
    id,
    fullName,
    phone,
    role,
    permissions
  });
}

export async function regenerateAgencyMemberInvite({ id, inviteMode = 'set_password', expiryHours = 168 }) {
  return callTeamEdge({
    action: 'regenerate_invite',
    id,
    inviteMode,
    expiryHours
  });
}

export async function resetAgencyMemberPassword({ id, newPassword }) {
  return callTeamEdge({
    action: 'reset_password',
    id,
    newPassword
  });
}

export async function toggleAgencyMemberActive({ id, isActive }) {
  return callTeamEdge({
    action: 'toggle_active',
    id,
    isActive
  });
}

export async function deleteAgencyMember({ id }) {
  return callTeamEdge({
    action: 'delete_member',
    id
  });
}

export async function verifyAgencyInviteToken(token) {
  return callTeamEdge({ action: 'verify_invite', token }, { requireAuth: false });
}

export async function acceptAgencyInviteToken({ token, password = '' }) {
  return callTeamEdge({ action: 'accept_invite', token, password }, { requireAuth: false });
}

export function buildAgencyInviteUrl(token) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://axonmarket.vip';
  return `${origin}/agencia/acceso?t=${encodeURIComponent(token)}`;
}

export function buildAgencyInviteWhatsAppUrl({ phone, agencyName, memberName, role, inviteUrl, inviteMode, expiresAt }) {
  const roleLabel = getRoleMeta(role).label;
  const expiryText = expiresAt
    ? new Date(expiresAt).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })
    : 'próximamente';
  const modeNote = inviteMode === 'quick_qr'
    ? 'Acceso rápido directo: solo abre el enlace o escanea tu QR para entrar.'
    : 'Al abrir el enlace podrás crear tu contraseña personal y entrar de inmediato.';
  const lines = [
    `Hola ${memberName || ''},`,
    ``,
    `Tienes un acceso asignado al Portal de Agencia *${agencyName || 'AxonMarket'}*.`,
    `Rol asignado: *${roleLabel}*`,
    `Vence: ${expiryText}`,
    ``,
    `Enlace de ingreso:`,
    inviteUrl,
    ``,
    modeNote
  ];
  const digits = String(phone || '').replace(/[^\d]/g, '');
  let waPhone = digits;
  if (waPhone.startsWith('0') && waPhone.length === 11) {
    waPhone = '58' + waPhone.slice(1);
  } else if (waPhone.length === 10 && (waPhone.startsWith('412') || waPhone.startsWith('414') || waPhone.startsWith('424') || waPhone.startsWith('416') || waPhone.startsWith('426'))) {
    waPhone = '58' + waPhone;
  }
  const base = waPhone ? `https://wa.me/${waPhone}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function generateSafePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = 'Ax';
  const arr = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    for (const b of arr) out += chars[b % chars.length];
  } else {
    for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out + '!';
}
