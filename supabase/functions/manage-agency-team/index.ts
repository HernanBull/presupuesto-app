import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const VALID_ROLES = ['owner', 'supervisor', 'dispatcher', 'support', 'finance', 'viewer']
const VALID_MODULES = [
  'dashboard',
  'despacho',
  'flota',
  'alcance',
  'tarifas',
  'reportes',
  'finanzas',
  'comunicacion',
  'mensajes',
  'auditoria',
  'equipo'
]
const VALID_INVITE_MODES = ['set_password', 'quick_qr']
const ALLOWED_EXPIRY_HOURS = [24, 72, 168, 720] // 24h, 3d, 7d, 30d

function jsonRes(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function generateSecureToken(bytes = 32): string {
  const arr = new Uint8Array(bytes)
  crypto.getRandomValues(arr)
  let hex = ''
  for (const b of arr) hex += b.toString(16).padStart(2, '0')
  return hex
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', data)
  const bytes = new Uint8Array(digest)
  let hex = ''
  for (const b of bytes) hex += b.toString(16).padStart(2, '0')
  return hex
}

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const arr = new Uint8Array(18)
  crypto.getRandomValues(arr)
  let out = 'Ax!'
  for (const b of arr) out += chars[b % chars.length]
  return out
}

function sanitizePermissions(raw: unknown): Record<string, boolean> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out: Record<string, boolean> = {}
  let count = 0
  for (const mod of VALID_MODULES) {
    if (typeof (raw as Record<string, unknown>)[mod] === 'boolean') {
      out[mod] = (raw as Record<string, unknown>)[mod] as boolean
      count++
    }
  }
  return count > 0 ? out : null
}

function sanitizeMemberRow(row: Record<string, unknown>) {
  // Nunca devolver invite_token_hash al cliente
  const {
    invite_token_hash: _omitHash,
    ...safe
  } = row
  return {
    ...safe,
    has_pending_invite: Boolean(
      _omitHash &&
      row.invite_expires_at &&
      new Date(String(row.invite_expires_at)).getTime() > Date.now() &&
      !row.invite_used_at
    ),
    invite_expired: Boolean(
      _omitHash &&
      row.invite_expires_at &&
      new Date(String(row.invite_expires_at)).getTime() <= Date.now() &&
      !row.invite_used_at
    )
  }
}

function clampExpiryHours(raw: unknown): number {
  const n = Number(raw)
  if (ALLOWED_EXPIRY_HOURS.includes(n)) return n
  if (Number.isFinite(n) && n >= 1 && n <= 720) return Math.round(n)
  return 168 // 7 días por defecto
}

function canManageTeam(caller: { role?: string; permissions?: Record<string, boolean> | null }): boolean {
  if (caller.role === 'owner') return true
  if (caller.permissions && caller.permissions.equipo === true) return true
  return false
}

function isSchemaMissingError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase()
  const code = String(err?.code || '')
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('invite_token_hash') ||
    msg.includes('invite_mode') ||
    msg.includes('invite_expires_at') ||
    msg.includes('permissions')
  )
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const body = await req.json().catch(() => ({}))
    const action = String(body?.action || '')

    // =========================================================================
    // ACCIONES PÚBLICAS (autenticadas únicamente por token QR criptográfico)
    // =========================================================================
    if (action === 'verify_invite') {
      const token = String(body?.token || '').trim()
      if (!token || token.length < 32) {
        return jsonRes({ success: false, code: 'INVALID_TOKEN', error: 'El enlace o código QR no es válido.' }, 400)
      }

      const tokenHash = await sha256Hex(token)
      const { data: member, error } = await supabase
        .from('delivery_agency_users')
        .select('id, agency_id, email, full_name, role, is_active, invite_mode, invite_expires_at, invite_used_at, delivery_agencies(id, name, city, code, is_active)')
        .eq('invite_token_hash', tokenHash)
        .maybeSingle()

      if (error) {
        if (isSchemaMissingError(error)) {
          return jsonRes({ success: false, code: 'MIGRATION_REQUIRED', error: 'Falta ejecutar supabase/fase_agency_team_roles_qr.sql en Supabase.' }, 503)
        }
        throw error
      }

      if (!member) {
        return jsonRes({ success: false, code: 'NOT_FOUND', error: 'Este código QR fue revocado, reemplazado o no existe.' }, 404)
      }

      if (!member.is_active) {
        return jsonRes({ success: false, code: 'SUSPENDED', error: 'Tu acceso está suspendido. Consulta con el administrador de la agencia.' }, 403)
      }

      const agency = (member as any).delivery_agencies
      if (!agency || agency.is_active === false) {
        return jsonRes({ success: false, code: 'AGENCY_PAUSED', error: 'La agencia se encuentra temporalmente en pausa.' }, 403)
      }

      const expiresAtMs = member.invite_expires_at ? new Date(member.invite_expires_at).getTime() : 0
      if (!expiresAtMs || expiresAtMs <= Date.now()) {
        return jsonRes({ success: false, code: 'EXPIRED', error: 'Este código QR ha vencido. Pide uno nuevo al administrador.' }, 410)
      }

      if (member.invite_mode === 'set_password' && member.invite_used_at) {
        return jsonRes({ success: false, code: 'ALREADY_USED', error: 'Este enlace de bienvenida ya fue utilizado. Inicia sesión con tu correo y clave o solicita un nuevo QR.' }, 410)
      }

      return jsonRes({
        success: true,
        invite: {
          memberName: member.full_name,
          email: member.email,
          role: member.role,
          inviteMode: member.invite_mode || 'set_password',
          expiresAt: member.invite_expires_at,
          agency: {
            id: agency.id,
            name: agency.name,
            city: agency.city,
            code: agency.code
          }
        }
      })
    }

    if (action === 'accept_invite') {
      const token = String(body?.token || '').trim()
      const newPassword = body?.password ? String(body.password) : ''
      if (!token || token.length < 32) {
        return jsonRes({ success: false, code: 'INVALID_TOKEN', error: 'Token QR inválido.' }, 400)
      }

      const tokenHash = await sha256Hex(token)
      const { data: member, error } = await supabase
        .from('delivery_agency_users')
        .select('id, agency_id, auth_user_id, email, full_name, role, permissions, is_active, invite_mode, invite_expires_at, invite_used_at, delivery_agencies(id, name, is_active)')
        .eq('invite_token_hash', tokenHash)
        .maybeSingle()

      if (error) {
        if (isSchemaMissingError(error)) {
          return jsonRes({ success: false, code: 'MIGRATION_REQUIRED', error: 'Falta ejecutar supabase/fase_agency_team_roles_qr.sql en Supabase.' }, 503)
        }
        throw error
      }

      if (!member) {
        return jsonRes({ success: false, code: 'NOT_FOUND', error: 'Este código QR fue revocado o no existe.' }, 404)
      }
      if (!member.is_active) {
        return jsonRes({ success: false, code: 'SUSPENDED', error: 'Tu usuario está suspendido.' }, 403)
      }
      const agency = (member as any).delivery_agencies
      if (!agency || agency.is_active === false) {
        return jsonRes({ success: false, code: 'AGENCY_PAUSED', error: 'La agencia está temporalmente pausada.' }, 403)
      }
      const expiresAtMs = member.invite_expires_at ? new Date(member.invite_expires_at).getTime() : 0
      if (!expiresAtMs || expiresAtMs <= Date.now()) {
        return jsonRes({ success: false, code: 'EXPIRED', error: 'Este código QR ha vencido. Solicita uno nuevo.' }, 410)
      }

      const mode = member.invite_mode || 'set_password'
      let authUserId = member.auth_user_id

      // Asegurar que exista auth.user vinculado
      if (!authUserId) {
        const { data: listData } = await supabase.auth.admin.listUsers({ perPage: 1000 })
        const existing = listData?.users?.find((u: any) => (u.email || '').toLowerCase() === member.email.toLowerCase())
        if (existing) {
          authUserId = existing.id
        } else {
          const { data: created, error: createErr } = await supabase.auth.admin.createUser({
            email: member.email,
            password: newPassword.length >= 6 ? newPassword : generateTempPassword(),
            email_confirm: true,
            user_metadata: {
              full_name: member.full_name,
              role: 'delivery_agency',
              agency_id: member.agency_id,
              agency_role: member.role
            }
          })
          if (createErr) throw createErr
          authUserId = created?.user?.id || null
        }
      }

      const nowIso = new Date().toISOString()

      if (mode === 'set_password') {
        if (member.invite_used_at) {
          return jsonRes({ success: false, code: 'ALREADY_USED', error: 'Este enlace ya fue utilizado. Inicia sesión normalmente.' }, 410)
        }
        if (newPassword.length < 6) {
          return jsonRes({ success: false, code: 'WEAK_PASSWORD', error: 'La contraseña debe tener al menos 6 caracteres.' }, 400)
        }

        const { error: pwErr } = await supabase.auth.admin.updateUserById(authUserId!, {
          password: newPassword,
          email_confirm: true,
          ban_duration: 'none'
        })
        if (pwErr) throw pwErr

        await supabase
          .from('delivery_agency_users')
          .update({
            auth_user_id: authUserId,
            invite_token_hash: null,
            invite_used_at: nowIso,
            last_login_at: nowIso,
            updated_at: nowIso
          })
          .eq('id', member.id)

        return jsonRes({
          success: true,
          mode: 'set_password',
          email: member.email,
          role: member.role,
          agencyId: member.agency_id,
          message: 'Contraseña configurada. Ingresando al portal...'
        })
      }

      // mode === 'quick_qr': acceso directo con magiclink efímero (sin contraseña)
      const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({
        type: 'magiclink',
        email: member.email
      })
      if (linkErr || !linkData?.properties?.hashed_token) {
        throw linkErr || new Error('No se pudo generar el enlace temporal de acceso.')
      }

      await supabase
        .from('delivery_agency_users')
        .update({
          auth_user_id: authUserId,
          last_login_at: nowIso,
          updated_at: nowIso
        })
        .eq('id', member.id)

      return jsonRes({
        success: true,
        mode: 'quick_qr',
        email: member.email,
        role: member.role,
        agencyId: member.agency_id,
        tokenHash: linkData.properties.hashed_token,
        message: 'Acceso QR verificado. Entrando al panel...'
      })
    }

    // =========================================================================
    // ACCIONES AUTENTICADAS (exigen JWT real de Dueño / Admin de esa agencia)
    // =========================================================================
    const authHeader = req.headers.get('Authorization') || req.headers.get('authorization') || ''
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!jwt) {
      return jsonRes({ success: false, error: 'Sesión no autorizada. Vuelve a iniciar sesión.' }, 401)
    }

    const { data: authUserData, error: authUserErr } = await supabase.auth.getUser(jwt)
    const authUser = authUserData?.user
    if (authUserErr || !authUser?.email) {
      return jsonRes({ success: false, error: 'Token de sesión inválido o expirado.' }, 401)
    }

    const { data: caller, error: callerErr } = await supabase
      .from('delivery_agency_users')
      .select('id, agency_id, auth_user_id, email, full_name, role, permissions, is_active')
      .ilike('email', authUser.email)
      .eq('is_active', true)
      .maybeSingle()

    if (callerErr) {
      // Fallback si la columna permissions aún no existe por migración pendiente
      if (isSchemaMissingError(callerErr)) {
        return jsonRes({
          success: false,
          code: 'MIGRATION_REQUIRED',
          error: 'Ejecuta primero supabase/fase_agency_team_roles_qr.sql en Supabase SQL Editor.'
        }, 503)
      }
      throw callerErr
    }

    if (!caller || !caller.agency_id) {
      return jsonRes({ success: false, error: 'No estás vinculado a ninguna agencia activa.' }, 403)
    }

    if (!canManageTeam(caller)) {
      return jsonRes({ success: false, error: 'Solo el Dueño o un usuario con permiso de Equipo puede gestionar trabajadores.' }, 403)
    }

    const agencyId = caller.agency_id

    if (action === 'list_team') {
      const { data: members, error: listErr } = await supabase
        .from('delivery_agency_users')
        .select('id, agency_id, auth_user_id, email, full_name, phone, role, permissions, is_active, invite_token_hash, invite_mode, invite_expires_at, invite_used_at, last_login_at, created_at, updated_at')
        .eq('agency_id', agencyId)
        .order('created_at', { ascending: false })

      if (listErr) {
        if (isSchemaMissingError(listErr)) {
          return jsonRes({ success: false, code: 'MIGRATION_REQUIRED', error: 'Ejecuta primero supabase/fase_agency_team_roles_qr.sql en Supabase SQL Editor.' }, 503)
        }
        throw listErr
      }

      return jsonRes({
        success: true,
        members: (members || []).map((m) => sanitizeMemberRow(m as Record<string, unknown>))
      })
    }

    if (action === 'create_member') {
      const fullName = String(body?.fullName || '').trim()
      const cleanEmail = String(body?.email || '').trim().toLowerCase()
      const phone = body?.phone ? String(body.phone).trim() : null
      const role = VALID_ROLES.includes(String(body?.role)) ? String(body.role) : 'dispatcher'
      const permissions = sanitizePermissions(body?.permissions)
      const inviteMode = VALID_INVITE_MODES.includes(String(body?.inviteMode)) ? String(body.inviteMode) : 'set_password'
      const expiryHours = clampExpiryHours(body?.expiryHours)
      const manualPassword = body?.password ? String(body.password) : ''

      if (!fullName || !cleanEmail) {
        return jsonRes({ success: false, error: 'Nombre completo y correo electrónico son obligatorios.' }, 400)
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return jsonRes({ success: false, error: 'Ingresa un correo electrónico válido.' }, 400)
      }
      if (manualPassword && manualPassword.length < 6) {
        return jsonRes({ success: false, error: 'La contraseña manual debe tener al menos 6 caracteres.' }, 400)
      }

      // Evitar pisar un usuario que pertenezca a OTRA agencia
      const { data: existingMember } = await supabase
        .from('delivery_agency_users')
        .select('id, agency_id')
        .ilike('email', cleanEmail)
        .maybeSingle()

      if (existingMember && existingMember.agency_id !== agencyId) {
        return jsonRes({ success: false, error: 'Ese correo ya está registrado en otra agencia.' }, 409)
      }

      // 1. Crear/recuperar usuario en Supabase Auth
      let authUserId: string | null = null
      const initialPassword = manualPassword || generateTempPassword()
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email: cleanEmail,
        password: initialPassword,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          role: 'delivery_agency',
          agency_id: agencyId,
          agency_role: role
        }
      })

      if (createErr) {
        const msg = (createErr.message || '').toLowerCase()
        if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
          const { data: listData } = await supabase.auth.admin.listUsers({ perPage: 1000 })
          const existing = listData?.users?.find((u: any) => (u.email || '').toLowerCase() === cleanEmail)
          if (!existing) throw createErr
          // Seguridad: no tomar cuentas de otras agencias ni superadmin sin vínculo existente en esta agencia
          if (!existingMember) {
            return jsonRes({
              success: false,
              error: 'Este correo ya tiene una cuenta en AxonMarket. Usa un correo exclusivo para el trabajador.'
            }, 409)
          }
          authUserId = existing.id
          await supabase.auth.admin.updateUserById(authUserId, {
            ...(manualPassword ? { password: manualPassword } : {}),
            email_confirm: true,
            ban_duration: 'none',
            user_metadata: {
              ...(existing.user_metadata || {}),
              full_name: fullName,
              role: 'delivery_agency',
              agency_id: agencyId,
              agency_role: role
            }
          })
        } else {
          throw createErr
        }
      } else {
        authUserId = created?.user?.id || null
      }

      // 2. Generar token QR criptográfico (solo guardamos hash SHA-256)
      const rawToken = generateSecureToken(32)
      const tokenHash = await sha256Hex(rawToken)
      const expiresAt = new Date(Date.now() + expiryHours * 3600 * 1000).toISOString()
      const nowIso = new Date().toISOString()

      const payload: Record<string, unknown> = {
        agency_id: agencyId,
        auth_user_id: authUserId,
        email: cleanEmail,
        full_name: fullName,
        phone,
        role,
        permissions,
        is_active: true,
        invite_token_hash: tokenHash,
        invite_mode: inviteMode,
        invite_expires_at: expiresAt,
        invite_used_at: null,
        created_by: caller.id,
        updated_at: nowIso
      }

      const { data: savedMember, error: dbErr } = await supabase
        .from('delivery_agency_users')
        .upsert([payload], { onConflict: 'email' })
        .select('id, agency_id, auth_user_id, email, full_name, phone, role, permissions, is_active, invite_token_hash, invite_mode, invite_expires_at, invite_used_at, last_login_at, created_at, updated_at')
        .single()

      if (dbErr) throw dbErr

      return jsonRes({
        success: true,
        member: sanitizeMemberRow(savedMember as Record<string, unknown>),
        inviteToken: rawToken,
        inviteExpiresAt: expiresAt,
        inviteMode,
        message: `Trabajador "${fullName}" creado con código QR listo para compartir.`
      })
    }

    // Helper para validar pertenencia estricta al mismo agency_id
    const requireSameAgencyMember = async (memberId: string) => {
      if (!memberId) return null
      const { data } = await supabase
        .from('delivery_agency_users')
        .select('id, agency_id, auth_user_id, email, full_name, role, is_active')
        .eq('id', memberId)
        .eq('agency_id', agencyId)
        .maybeSingle()
      return data
    }

    const countActiveOwners = async () => {
      const { count } = await supabase
        .from('delivery_agency_users')
        .select('id', { count: 'exact', head: true })
        .eq('agency_id', agencyId)
        .eq('role', 'owner')
        .eq('is_active', true)
      return count || 0
    }

    if (action === 'update_member') {
      const memberId = String(body?.id || '')
      const target = await requireSameAgencyMember(memberId)
      if (!target) return jsonRes({ success: false, error: 'Trabajador no encontrado en tu agencia.' }, 404)

      const nextRole = VALID_ROLES.includes(String(body?.role)) ? String(body.role) : target.role
      if (target.role === 'owner' && nextRole !== 'owner') {
        const owners = await countActiveOwners()
        if (owners <= 1) {
          return jsonRes({ success: false, error: 'No puedes cambiar el rol del último Dueño activo de la agencia.' }, 400)
        }
      }

      const updateFields: Record<string, unknown> = {
        role: nextRole,
        updated_at: new Date().toISOString()
      }
      if (typeof body?.fullName === 'string' && body.fullName.trim()) {
        updateFields.full_name = body.fullName.trim()
      }
      if (body?.phone !== undefined) {
        updateFields.phone = body.phone ? String(body.phone).trim() : null
      }
      if (body?.permissions !== undefined) {
        updateFields.permissions = sanitizePermissions(body.permissions)
      }

      const { data: updated, error: updErr } = await supabase
        .from('delivery_agency_users')
        .update(updateFields)
        .eq('id', target.id)
        .eq('agency_id', agencyId)
        .select('id, agency_id, auth_user_id, email, full_name, phone, role, permissions, is_active, invite_token_hash, invite_mode, invite_expires_at, invite_used_at, last_login_at, created_at, updated_at')
        .single()

      if (updErr) throw updErr

      if (target.auth_user_id) {
        try {
          await supabase.auth.admin.updateUserById(target.auth_user_id, {
            user_metadata: {
              full_name: String(updateFields.full_name || target.full_name),
              role: 'delivery_agency',
              agency_id: agencyId,
              agency_role: nextRole
            }
          })
        } catch {}
      }

      return jsonRes({
        success: true,
        member: sanitizeMemberRow(updated as Record<string, unknown>),
        message: 'Perfil y permisos actualizados.'
      })
    }

    if (action === 'regenerate_invite') {
      const memberId = String(body?.id || '')
      const target = await requireSameAgencyMember(memberId)
      if (!target) return jsonRes({ success: false, error: 'Trabajador no encontrado en tu agencia.' }, 404)
      if (!target.is_active) return jsonRes({ success: false, error: 'Reactiva al usuario antes de generar un código QR.' }, 400)

      const inviteMode = VALID_INVITE_MODES.includes(String(body?.inviteMode)) ? String(body.inviteMode) : 'set_password'
      const expiryHours = clampExpiryHours(body?.expiryHours)
      const rawToken = generateSecureToken(32)
      const tokenHash = await sha256Hex(rawToken)
      const expiresAt = new Date(Date.now() + expiryHours * 3600 * 1000).toISOString()

      const { data: updated, error: updErr } = await supabase
        .from('delivery_agency_users')
        .update({
          invite_token_hash: tokenHash,
          invite_mode: inviteMode,
          invite_expires_at: expiresAt,
          invite_used_at: null,
          updated_at: new Date().toISOString()
        })
        .eq('id', target.id)
        .eq('agency_id', agencyId)
        .select('id, agency_id, auth_user_id, email, full_name, phone, role, permissions, is_active, invite_token_hash, invite_mode, invite_expires_at, invite_used_at, last_login_at, created_at, updated_at')
        .single()

      if (updErr) throw updErr

      return jsonRes({
        success: true,
        member: sanitizeMemberRow(updated as Record<string, unknown>),
        inviteToken: rawToken,
        inviteExpiresAt: expiresAt,
        inviteMode,
        message: 'Nuevo código QR generado. El QR anterior quedó invalidado.'
      })
    }

    if (action === 'reset_password') {
      const memberId = String(body?.id || '')
      const newPassword = String(body?.newPassword || '')
      const target = await requireSameAgencyMember(memberId)
      if (!target) return jsonRes({ success: false, error: 'Trabajador no encontrado en tu agencia.' }, 404)
      if (!target.auth_user_id) return jsonRes({ success: false, error: 'El usuario aún no tiene cuenta de autenticación vinculada.' }, 400)
      if (newPassword.length < 6) return jsonRes({ success: false, error: 'La contraseña debe tener al menos 6 caracteres.' }, 400)

      const { error } = await supabase.auth.admin.updateUserById(target.auth_user_id, {
        password: newPassword,
        email_confirm: true
      })
      if (error) throw error

      return jsonRes({ success: true, message: 'Contraseña actualizada correctamente.' })
    }

    if (action === 'toggle_active') {
      const memberId = String(body?.id || '')
      const nextActive = Boolean(body?.isActive)
      const target = await requireSameAgencyMember(memberId)
      if (!target) return jsonRes({ success: false, error: 'Trabajador no encontrado en tu agencia.' }, 404)

      if (!nextActive && target.role === 'owner') {
        const owners = await countActiveOwners()
        if (owners <= 1) {
          return jsonRes({ success: false, error: 'No puedes suspender al último Dueño activo de la agencia.' }, 400)
        }
      }

      const updateFields: Record<string, unknown> = {
        is_active: nextActive,
        updated_at: new Date().toISOString()
      }
      if (!nextActive) {
        // Revocar inmediatamente cualquier QR activo al suspender
        updateFields.invite_token_hash = null
        updateFields.invite_expires_at = null
      }

      const { error } = await supabase
        .from('delivery_agency_users')
        .update(updateFields)
        .eq('id', target.id)
        .eq('agency_id', agencyId)

      if (error) throw error

      if (target.auth_user_id) {
        try {
          await supabase.auth.admin.updateUserById(target.auth_user_id, {
            ban_duration: nextActive ? 'none' : '876000h'
          })
        } catch {}
      }

      return jsonRes({
        success: true,
        message: nextActive ? 'Acceso reactivado.' : 'Acceso suspendido y código QR revocado.'
      })
    }

    if (action === 'delete_member') {
      const memberId = String(body?.id || '')
      const target = await requireSameAgencyMember(memberId)
      if (!target) return jsonRes({ success: false, error: 'Trabajador no encontrado en tu agencia.' }, 404)

      if (target.id === caller.id) {
        return jsonRes({ success: false, error: 'No puedes eliminar tu propio usuario mientras tienes la sesión abierta.' }, 400)
      }
      if (target.role === 'owner') {
        const owners = await countActiveOwners()
        if (owners <= 1) {
          return jsonRes({ success: false, error: 'No puedes eliminar al último Dueño activo de la agencia.' }, 400)
        }
      }

      const { error } = await supabase
        .from('delivery_agency_users')
        .delete()
        .eq('id', target.id)
        .eq('agency_id', agencyId)

      if (error) throw error

      if (target.auth_user_id) {
        try {
          await supabase.auth.admin.deleteUser(target.auth_user_id)
        } catch {}
      }

      return jsonRes({ success: true, message: 'Trabajador eliminado y acceso revocado.' })
    }

    return jsonRes({ success: false, error: 'Acción no válida.' }, 400)
  } catch (err: any) {
    console.error('Error en manage-agency-team:', err)
    return jsonRes({ success: false, error: err?.message || 'Error interno en el servidor.' }, 500)
  }
})
