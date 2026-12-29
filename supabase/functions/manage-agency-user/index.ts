import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const { action, superKey } = body

    const EXPECTED_KEY = Deno.env.get('SUPERADMIN_KEY') || 'cac2003'
    if (!superKey || superKey !== EXPECTED_KEY) {
      return new Response(JSON.stringify({ success: false, error: 'No autorizado. SuperKey inválida.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    if (action === 'create') {
      const { agencyId, email, password, fullName, phone, role } = body
      const cleanEmail = String(email || '').trim().toLowerCase()
      const cleanName = String(fullName || '').trim()
      const cleanRole = ['owner', 'dispatcher', 'finance'].includes(role) ? role : 'owner'

      if (!agencyId || !cleanEmail || !password || !cleanName) {
        return new Response(JSON.stringify({ success: false, error: 'Faltan campos obligatorios (agencia, nombre, correo, contraseña).' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      if (String(password).length < 6) {
        return new Response(JSON.stringify({ success: false, error: 'La contraseña debe tener al menos 6 caracteres.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      // Verificar que la agencia exista
      const { data: agency, error: agErr } = await supabase
        .from('delivery_agencies')
        .select('id, name')
        .eq('id', agencyId)
        .maybeSingle()

      if (agErr || !agency) {
        return new Response(JSON.stringify({ success: false, error: 'La agencia seleccionada no existe.' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      // 1. Crear usuario real en Supabase Auth (sin requerir confirmación de correo)
      let authUserId: string | null = null
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email: cleanEmail,
        password: String(password),
        email_confirm: true,
        user_metadata: {
          full_name: cleanName,
          role: 'delivery_agency',
          agency_id: agencyId,
          agency_role: cleanRole
        }
      })

      if (createErr) {
        const msg = (createErr.message || '').toLowerCase()
        if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
          // Buscar usuario existente y actualizar su contraseña y metadata
          const { data: listData } = await supabase.auth.admin.listUsers({ perPage: 1000 })
          const existing = listData?.users?.find((u: any) => (u.email || '').toLowerCase() === cleanEmail)
          if (!existing) throw createErr
          authUserId = existing.id
          await supabase.auth.admin.updateUserById(authUserId, {
            password: String(password),
            email_confirm: true,
            user_metadata: {
              ...(existing.user_metadata || {}),
              full_name: cleanName,
              role: 'delivery_agency',
              agency_id: agencyId,
              agency_role: cleanRole
            }
          })
        } else {
          throw createErr
        }
      } else {
        authUserId = created?.user?.id || null
      }

      // 2. Registrar en public.delivery_agency_users vinculado a la agencia
      const { data: agencyUser, error: dbErr } = await supabase
        .from('delivery_agency_users')
        .upsert([{
          agency_id: agencyId,
          auth_user_id: authUserId,
          email: cleanEmail,
          full_name: cleanName,
          phone: phone ? String(phone).trim() : null,
          role: cleanRole,
          is_active: true,
          updated_at: new Date().toISOString()
        }], { onConflict: 'email' })
        .select('*, delivery_agencies(name)')
        .single()

      if (dbErr) throw dbErr

      return new Response(JSON.stringify({
        success: true,
        user: agencyUser,
        message: `Usuario de agencia "${cleanName}" creado y vinculado a ${agency.name}.`
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (action === 'reset_password') {
      const { authUserId, newPassword } = body
      if (!authUserId || !newPassword || String(newPassword).length < 6) {
        return new Response(JSON.stringify({ success: false, error: 'Se requiere authUserId y una contraseña de al menos 6 caracteres.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      const { error } = await supabase.auth.admin.updateUserById(authUserId, { password: String(newPassword) })
      if (error) throw error
      return new Response(JSON.stringify({ success: true, message: 'Contraseña actualizada correctamente.' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (action === 'toggle_active') {
      const { id, authUserId, isActive } = body
      if (!id) throw new Error('id es requerido')
      const { error } = await supabase
        .from('delivery_agency_users')
        .update({ is_active: Boolean(isActive), updated_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error

      if (authUserId) {
        try {
          await supabase.auth.admin.updateUserById(authUserId, {
            ban_duration: isActive ? 'none' : '876000h'
          })
        } catch {}
      }

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (action === 'delete') {
      const { id, authUserId } = body
      if (!id) throw new Error('id es requerido')
      const { error } = await supabase.from('delivery_agency_users').delete().eq('id', id)
      if (error) throw error

      if (authUserId) {
        try {
          await supabase.auth.admin.deleteUser(authUserId)
        } catch {}
      }

      return new Response(JSON.stringify({ success: true, message: 'Acceso revocado y usuario eliminado.' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ success: false, error: 'Acción no válida.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err: any) {
    console.error('Error en manage-agency-user:', err)
    return new Response(JSON.stringify({ success: false, error: err.message || 'Error interno' }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
